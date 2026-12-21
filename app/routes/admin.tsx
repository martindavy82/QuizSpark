import { env } from "cloudflare:workers";
import { and, asc, count, desc, eq, max, or } from "drizzle-orm";
import { Form, Link, useNavigation } from "react-router";
import { ArrowLeft, Globe, Lock, Shield, Trash2 } from "lucide-react";

import type { Route } from "./+types/admin";
import type { AuthEnv } from "../lib/auth.server";
import { requireAdmin } from "../lib/guards.server";
import { getDb, schema } from "../lib/db.server";
import { updateQuizSharing } from "../lib/quizzes.server";
import { getAiQuizEnabled, setAiQuizEnabled } from "../lib/site-settings.server";
import {
  AI_QUIZ_DAILY_QUESTION_LIMIT,
  AI_QUIZ_DAILY_REQUEST_LIMIT,
} from "../lib/ai-quiz";
import { formatEditedAt } from "../lib/quiz";
import { Action, Header, Panel, Shell } from "../components/quizspark-ui";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Admin — QuizSpark" }];
}

async function deleteLiveRoom(sessionId: string) {
  const stub = env.QUIZ_ROOM.get(env.QUIZ_ROOM.idFromName(sessionId));
  const response = await stub.fetch(
    new Request("https://quiz-room.internal/delete-session", { method: "POST" }),
  );
  if (!response.ok) {
    throw new Error(`Could not clear live data for quiz session ${sessionId}.`);
  }
}

export async function loader({ request }: Route.LoaderArgs) {
  const me = await requireAdmin(env as unknown as AuthEnv, request);
  const db = getDb(env.DB);

  const [users, activity, quizUsage, sharedQuizzes, notices, aiQuizEnabled] = await Promise.all([
    db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        role: schema.user.role,
        emailVerified: schema.user.emailVerified,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .orderBy(asc(schema.user.name)),
    db
      .select({
        userId: schema.userActivity.userId,
        lastSignInAt: schema.userActivity.lastSignInAt,
      })
      .from(schema.userActivity),
    db
      .select({
        userId: schema.quizSession.hostUserId,
        sessionCount: count(),
        lastQuizActivityAt: max(schema.quizSession.updatedAt),
      })
      .from(schema.quizSession)
      .groupBy(schema.quizSession.hostUserId),
    db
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
      .orderBy(desc(schema.quiz.editedAt)),
    db
      .select({
        userId: schema.adminNotice.userId,
        message: schema.adminNotice.message,
        createdAt: schema.adminNotice.createdAt,
        acknowledgedAt: schema.adminNotice.acknowledgedAt,
      })
      .from(schema.adminNotice),
    getAiQuizEnabled(env.DB),
  ]);
  const activityByUser = new Map(activity.map((row) => [row.userId, row.lastSignInAt]));
  const usageByUser = new Map(quizUsage.map((row) => [row.userId, row]));
  const noticeByUser = new Map(notices.map((row) => [row.userId, row]));

  return {
    currentUserId: me.id,
    users: users.map((u) => ({
      ...u,
      createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
      lastSignInAt: activityByUser.get(u.id) ?? null,
      quizSessionCount: usageByUser.get(u.id)?.sessionCount ?? 0,
      lastQuizActivityAt: usageByUser.get(u.id)?.lastQuizActivityAt ?? null,
      adminNotice: noticeByUser.get(u.id) ?? null,
    })),
    sharedQuizzes,
    aiQuizEnabled,
  };
}

export async function action({ request }: Route.ActionArgs) {
  const me = await requireAdmin(env as unknown as AuthEnv, request);
  const db = getDb(env.DB);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");

  if (intent === "toggle-ai-quiz") {
    const enabledValue = form.get("enabled");
    if (enabledValue !== "true" && enabledValue !== "false") {
      return { ok: false as const, message: "Invalid AI quiz setting." };
    }
    const enabled = enabledValue === "true";
    await setAiQuizEnabled(env.DB, enabled, me.id);
    return {
      ok: true as const,
      message: `AI quiz creation is now ${enabled ? "enabled for signed-in users" : "disabled"}.`,
    };
  }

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

  if (intent === "send-warning") {
    const userId = String(form.get("userId") ?? "");
    const message = String(form.get("message") ?? "").trim();
    if (!userId) return { ok: false as const, message: "Missing user." };
    if (userId === me.id) {
      return { ok: false as const, message: "You can't send yourself an account warning." };
    }
    if (!message || message.length > 1200) {
      return { ok: false as const, message: "Enter a warning message of 1–1,200 characters." };
    }
    const [target] = await db
      .select({ name: schema.user.name })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    if (!target) return { ok: false as const, message: "User not found." };

    await db
      .insert(schema.adminNotice)
      .values({
        userId,
        message,
        createdAt: new Date().toISOString(),
        acknowledgedAt: null,
        createdByUserId: me.id,
      })
      .onConflictDoUpdate({
        target: schema.adminNotice.userId,
        set: {
          message,
          createdAt: new Date().toISOString(),
          acknowledgedAt: null,
          createdByUserId: me.id,
        },
      });
    return { ok: true as const, message: `Account warning sent to ${target.name}.` };
  }

  if (intent === "clear-warning") {
    const userId = String(form.get("userId") ?? "");
    if (!userId) return { ok: false as const, message: "Missing user." };
    await db.delete(schema.adminNotice).where(eq(schema.adminNotice.userId, userId));
    return { ok: true as const, message: "Account warning cleared." };
  }

  if (intent === "delete-user") {
    const userId = String(form.get("userId") ?? "");
    if (!userId) return { ok: false as const, message: "Missing user." };
    if (userId === me.id) {
      return { ok: false as const, message: "You can't delete your own account here." };
    }
    const [target] = await db
      .select({ id: schema.user.id, name: schema.user.name, role: schema.user.role })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);
    if (!target) return { ok: false as const, message: "User not found." };
    const [notice] = await db
      .select({ userId: schema.adminNotice.userId })
      .from(schema.adminNotice)
      .where(eq(schema.adminNotice.userId, userId))
      .limit(1);
    if (!notice) {
      return {
        ok: false as const,
        message: "Send an in-app warning before deleting this account.",
      };
    }
    if (target.role === "admin") {
      const admins = await db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(eq(schema.user.role, "admin"));
      if (admins.length <= 1) {
        return { ok: false as const, message: "There must be at least one admin." };
      }
    }

    const affectedSessions = await db
      .select({ id: schema.quizSession.id })
      .from(schema.quizSession)
      .leftJoin(schema.quiz, eq(schema.quizSession.quizId, schema.quiz.id))
      .where(
        or(
          eq(schema.quizSession.hostUserId, userId),
          eq(schema.quiz.ownerId, userId),
        ),
      );
    await Promise.all(affectedSessions.map((session) => deleteLiveRoom(session.id)));
    await db.delete(schema.user).where(eq(schema.user.id, userId));
    return {
      ok: true as const,
      message: `Deleted ${target.name}'s account and associated quizzes, sessions, and saved data.`,
    };
  }

  if (intent === "delete-quiz") {
    const quizId = String(form.get("quizId") ?? "");
    if (!quizId) return { ok: false as const, message: "Missing quiz." };
    const [target] = await db
      .select({ title: schema.quiz.title })
      .from(schema.quiz)
      .where(and(eq(schema.quiz.id, quizId), eq(schema.quiz.visibility, "public")))
      .limit(1);
    if (!target) return { ok: false as const, message: "Public quiz not found." };

    const relatedSessions = await db
      .select({ id: schema.quizSession.id })
      .from(schema.quizSession)
      .where(eq(schema.quizSession.quizId, quizId));
    await Promise.all(relatedSessions.map((session) => deleteLiveRoom(session.id)));
    await db
      .delete(schema.quiz)
      .where(and(eq(schema.quiz.id, quizId), eq(schema.quiz.visibility, "public")));
    return {
      ok: true as const,
      message: `Permanently deleted “${target.title}” and its questions and saved sessions.`,
    };
  }

  return { ok: false as const, message: "Unknown action." };
}

export default function Admin({ loaderData, actionData }: Route.ComponentProps) {
  const { currentUserId, users, sharedQuizzes, aiQuizEnabled } = loaderData;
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
        subtitle="Review account activity, send in-app warnings, manage roles, and moderate public quizzes."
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
        <h2 className="text-2xl font-black text-cyan-200">AI quiz creation</h2>
        <p className="mt-2 text-sm text-slate-300">
          This site-wide switch controls whether signed-in users can create AI quiz drafts. QuizSpark
          enforces a shared limit of {AI_QUIZ_DAILY_REQUEST_LIMIT} attempts or{" "}
          {AI_QUIZ_DAILY_QUESTION_LIMIT} requested questions per UTC day across all users. Cloudflare's
          10,000-Neuron free allowance is shared across the account and resets at 00:00 UTC; usage by
          other services counts toward it, but QuizSpark cannot see that usage. Workers AI requests
          stop on Workers Free when the allowance is used up. On Workers Paid, usage above the allowance
          is currently billed at $0.011 per 1,000 Neurons.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <p
            className={`font-black ${aiQuizEnabled ? "text-emerald-300" : "text-slate-400"}`}
            role="status"
          >
            Currently {aiQuizEnabled ? "enabled" : "disabled"}
          </p>
          <Form
            method="post"
            onSubmit={(event) => {
              if (
                !aiQuizEnabled &&
                !window.confirm(
                  "Enable AI quiz creation for all signed-in users? Cloudflare Workers AI usage may be billable depending on your account plan and other account usage.",
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <input type="hidden" name="intent" value="toggle-ai-quiz" />
            <input type="hidden" name="enabled" value={String(!aiQuizEnabled)} />
            <button
              type="submit"
              disabled={busy}
              aria-pressed={aiQuizEnabled}
              className={`rounded-xl border px-4 py-2 text-sm font-black disabled:opacity-50 ${
                aiQuizEnabled
                  ? "border-rose-300/30 bg-rose-300/10 text-rose-200 hover:bg-rose-300/20"
                  : "border-emerald-300/30 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20"
              }`}
            >
              {aiQuizEnabled ? "Disable AI quiz creation" : "Enable AI quiz creation"}
            </button>
          </Form>
        </div>
      </Panel>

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
                <th className="px-4 py-3 font-black">Last sign in</th>
                <th className="px-4 py-3 font-black">Last quiz activity</th>
                <th className="px-4 py-3 font-black">Quiz sessions</th>
                <th className="px-4 py-3 font-black">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-white/10">
                  <td className="min-w-52 px-4 py-3 font-bold text-white">
                    <div>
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
                    </div>
                    {u.adminNotice && (
                      <p className="mt-1 text-xs font-medium text-amber-200">
                        Warning {u.adminNotice.acknowledgedAt ? "read" : "unread"} ·{" "}
                        {formatEditedAt(u.adminNotice.createdAt)}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{u.email}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {u.emailVerified ? "Verified" : "Unverified"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                    {u.lastSignInAt ? formatEditedAt(u.lastSignInAt) : "Not recorded yet"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-400">
                    {u.lastQuizActivityAt
                      ? formatEditedAt(u.lastQuizActivityAt)
                      : "No quiz activity"}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{u.quizSessionCount}</td>
                  <td className="min-w-56 px-4 py-3">
                    <div className="space-y-3">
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
                      {u.id !== currentUserId && (
                        <details className="text-sm">
                          <summary className="cursor-pointer font-black text-amber-200 hover:text-yellow-200">
                            {u.adminNotice ? "Edit / resend warning" : "Send warning"}
                          </summary>
                          <div className="mt-2 space-y-2">
                            <Form method="post" className="space-y-2">
                              <input type="hidden" name="userId" value={u.id} />
                              <input type="hidden" name="intent" value="send-warning" />
                              <textarea
                                name="message"
                                required
                                maxLength={1200}
                                rows={3}
                                defaultValue={u.adminNotice?.message ?? ""}
                                placeholder="Explain why the account may be deleted and how the user can respond."
                                className="w-full rounded-lg border border-white/15 bg-slate-950 p-2 text-xs text-white"
                              />
                              <button
                                type="submit"
                                disabled={busy}
                                className="rounded-lg border border-amber-200/30 px-3 py-1.5 text-xs font-black text-amber-100 hover:bg-amber-200/10 disabled:opacity-50"
                              >
                                Send in-app warning
                              </button>
                            </Form>
                            {u.adminNotice && (
                              <Form method="post">
                                <input type="hidden" name="userId" value={u.id} />
                                <button
                                  type="submit"
                                  name="intent"
                                  value="clear-warning"
                                  disabled={busy}
                                  className="text-xs font-bold text-slate-400 underline hover:text-white disabled:opacity-50"
                                >
                                  Clear warning
                                </button>
                              </Form>
                            )}
                          </div>
                        </details>
                      )}
                      {u.id !== currentUserId && (
                        <Form
                          method="post"
                          onSubmit={(event) => {
                            if (
                              !window.confirm(
                                `Permanently delete ${u.name}'s account, owned quizzes, sessions, and saved question bank? This cannot be undone. Copies already cached on their devices cannot be remotely erased.`,
                              )
                            ) {
                              event.preventDefault();
                            }
                          }}
                        >
                          <input type="hidden" name="userId" value={u.id} />
                          <button
                            type="submit"
                            name="intent"
                            value="delete-user"
                            disabled={busy || !u.adminNotice}
                            title={
                              u.adminNotice
                                ? "Permanently delete this account and its data"
                                : "Send an in-app warning before deleting this account"
                            }
                            className="font-black text-rose-300 transition hover:text-rose-100 disabled:opacity-50"
                          >
                            Delete account
                          </button>
                          {!u.adminNotice && (
                            <p className="mt-1 text-xs font-medium text-slate-500">
                              Send a warning first to enable deletion.
                            </p>
                          )}
                        </Form>
                      )}
                    </div>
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
        <p className="mb-4 text-sm text-slate-400">
          Unpublish keeps a quiz privately available to its owner. Permanent deletion removes it,
          its questions, and saved sessions; copies already made by other users remain in their
          libraries.
        </p>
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
                <div className="flex flex-wrap gap-2">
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
                  <Form
                    method="post"
                    onSubmit={(event) => {
                      if (
                        !window.confirm(
                          `Permanently delete “${q.title}” and its questions and saved sessions? This cannot be undone. Copies already made by other users remain in their libraries.`,
                        )
                      ) {
                        event.preventDefault();
                      }
                    }}
                  >
                    <input type="hidden" name="quizId" value={q.id} />
                    <button
                      type="submit"
                      name="intent"
                      value="delete-quiz"
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-400/15 px-4 py-2 text-sm font-black text-rose-100 transition hover:bg-rose-400 hover:text-slate-950 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete permanently
                    </button>
                  </Form>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </Shell>
  );
}
