import { env } from "cloudflare:workers";
import { asc, desc, eq } from "drizzle-orm";
import { Form, Link, useNavigation } from "react-router";
import { ArrowLeft, Globe, Lock, Shield } from "lucide-react";

import type { Route } from "./+types/admin";
import type { AuthEnv } from "../lib/auth.server";
import { requireAdmin } from "../lib/guards.server";
import { getDb, schema } from "../lib/db.server";
import { updateQuizSharing } from "../lib/quizzes.server";
import { formatEditedAt } from "../lib/quiz";
import { Action, Header, Panel, Shell } from "../components/quizspark-ui";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Admin — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const me = await requireAdmin(env as unknown as AuthEnv, request);
  const db = getDb(env.DB);

  const users = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role,
      emailVerified: schema.user.emailVerified,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .orderBy(asc(schema.user.name));

  const sharedQuizzes = await db
    .select({
      id: schema.quiz.id,
      title: schema.quiz.title,
      visibility: schema.quiz.visibility,
      shareSlug: schema.quiz.shareSlug,
      playCount: schema.quiz.playCount,
      cloneCount: schema.quiz.cloneCount,
      editedAt: schema.quiz.editedAt,
      ownerName: schema.user.name,
    })
    .from(schema.quiz)
    .leftJoin(schema.user, eq(schema.quiz.ownerId, schema.user.id))
    .where(eq(schema.quiz.visibility, "public"))
    .orderBy(desc(schema.quiz.editedAt));

  return {
    currentUserId: me.id,
    users: users.map((u) => ({
      ...u,
      createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
    })),
    sharedQuizzes,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const me = await requireAdmin(env as unknown as AuthEnv, request);
  const db = getDb(env.DB);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  if (intent === "toggle-admin") {
    const userId = String(form.get("userId") ?? "");
    if (!userId) return { ok: false as const, message: "Missing user." };
    if (userId === me.id) {
      return { ok: false as const, message: "You can't change your own admin status." };
    }
    const [target] = await db
      .select({ role: schema.user.role, name: schema.user.name })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    if (!target) return { ok: false as const, message: "User not found." };

    const makeAdmin = target.role !== "admin";
    if (!makeAdmin) {
      const admins = await db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.role, "admin"));
      if (admins.length <= 1) {
        return { ok: false as const, message: "There must be at least one admin." };
      }
    }

    await db
      .update(schema.user)
      .set({ role: makeAdmin ? "admin" : "user", updatedAt: new Date() })
      .where(eq(schema.user.id, userId));

    return {
      ok: true as const,
      message: makeAdmin
        ? `${target.name} is now an admin.`
        : `Removed admin access for ${target.name}.`,
    };
  }

  if (intent === "unpublish-quiz") {
    const quizId = String(form.get("quizId") ?? "");
    if (!quizId) return { ok: false as const, message: "Missing quiz." };
    const result = await updateQuizSharing(env.DB, me.id, quizId, "private", true);
    if (!result.ok) return { ok: false as const, message: result.error };
    return { ok: true as const, message: `Unpublished “${result.quiz.title}” back to private.` };
  }

  return { ok: false as const, message: "Unknown action." };
}

export default function Admin({ loaderData, actionData }: Route.ComponentProps) {
  const { currentUserId, users, sharedQuizzes } = loaderData;
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  return (
    <Shell wide>
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link to="/">
          <Action type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quiz library
          </Action>
        </Link>
        <Link to="/explore">
          <Action type="button">
            <Globe className="mr-2 h-4 w-4" />
            Shared quizzes
          </Action>
        </Link>
      </div>

      <Header
        title="Admin"
        subtitle="Manage user roles and moderate publicly shared quizzes."
      />

      {actionData?.message && (
        <div
          className={`mt-5 rounded-xl border p-4 font-bold ${
            actionData.ok
              ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200"
              : "border-rose-300/30 bg-rose-300/10 text-rose-200"
          }`}
        >
          {actionData.message}
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-slate-900/85 p-5">
          <p className="text-4xl font-black text-cyan-300">{users.length}</p>
          <p className="mt-1 text-sm font-bold text-slate-400">Registered users</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/85 p-5">
          <p className="text-4xl font-black text-emerald-300">{sharedQuizzes.length}</p>
          <p className="mt-1 text-sm font-bold text-slate-400">Public shared quizzes</p>
        </div>
      </div>

      <Panel>
        <h2 className="flex items-center gap-2 text-2xl font-black text-cyan-200">
          <Shield className="h-6 w-6" /> Users ({users.length})
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 font-black">Name</th>
                <th className="px-4 py-3 font-black">Email</th>
                <th className="px-4 py-3 font-black">Status</th>
                <th className="px-4 py-3 font-black text-right">Role</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-white/10">
                  <td className="px-4 py-3 font-bold text-white">
                    {u.name}
                    {u.role === "admin" && (
                      <span className="ml-2 rounded-md bg-cyan-300/15 px-2 py-0.5 text-xs font-black text-cyan-300">
                        Admin
                      </span>
                    )}
                    {u.id === currentUserId && (
                      <span className="ml-2 rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-slate-300">
                        You
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{u.email}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {u.emailVerified ? "Verified" : "Unverified"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.id !== currentUserId && (
                      <Form method="post">
                        <input type="hidden" name="userId" value={u.id} />
                        <button
                          type="submit"
                          name="intent"
                          value="toggle-admin"
                          disabled={busy}
                          className="font-black text-cyan-300 transition hover:text-yellow-300 disabled:opacity-50"
                        >
                          {u.role === "admin" ? "Remove admin" : "Make admin"}
                        </button>
                      </Form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <h2 className="flex items-center gap-2 text-2xl font-black text-cyan-200">
          <Globe className="h-6 w-6" /> Public shared quizzes ({sharedQuizzes.length})
        </h2>
        {sharedQuizzes.length === 0 ? (
          <p className="text-slate-400">No public quizzes have been shared yet.</p>
        ) : (
          <div className="space-y-3">
            {sharedQuizzes.map((q) => (
              <div
                key={q.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-950/50 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    {q.shareSlug ? (
                      <Link
                        to={`/share/${q.shareSlug}`}
                        className="text-lg font-black text-white hover:text-cyan-300"
                      >
                        {q.title}
                      </Link>
                    ) : (
                      <span className="text-lg font-black text-white">{q.title}</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    By {q.ownerName || "Unknown"} · {q.playCount} plays · {q.cloneCount} copies ·
                    Updated {formatEditedAt(q.editedAt)}
                  </p>
                </div>
                <Form method="post">
                  <input type="hidden" name="quizId" value={q.id} />
                  <button
                    type="submit"
                    name="intent"
                    value="unpublish-quiz"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-2 text-sm font-black text-rose-200 transition hover:bg-rose-400 hover:text-slate-950 disabled:opacity-50"
                  >
                    <Lock className="h-4 w-4" />
                    Unpublish
                  </button>
                </Form>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </Shell>
  );
}
