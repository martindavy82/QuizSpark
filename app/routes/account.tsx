import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { Form, Link, useNavigation } from "react-router";
import { ArrowLeft, LogOut, Shield } from "lucide-react";

import type { Route } from "./+types/account";
import type { AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getDb, schema } from "../lib/db.server";
import { signOut } from "../lib/auth.client";
import { Action, Field, Header, Panel, Primary, Shell } from "../components/quizspark-ui";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Account — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  return {
    profile: {
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) {
    return { ok: false as const, error: "Please enter a name of at least 2 characters." };
  }

  await getDb(env.DB)
    .update(schema.user)
    .set({ name, updatedAt: new Date() })
    .where(eq(schema.user.id, user.id));

  return { ok: true as const };
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  const { profile } = loaderData;
  const nav = useNavigation();
  const busy = nav.state !== "idle";

  return (
    <Shell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link to="/">
          <Action type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quiz library
          </Action>
        </Link>
        <div className="flex items-center gap-3">
          {profile.role === "admin" && (
            <Link to="/admin">
              <Action type="button">
                <Shield className="mr-2 h-4 w-4" />
                Admin
              </Action>
            </Link>
          )}
          <Action
            type="button"
            onClick={async () => {
              await signOut();
              window.location.href = "/";
            }}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Action>
        </div>
      </div>

      <Header
        title="Your account"
        subtitle="Your display name appears as the author on quizzes you share publicly."
      />

      <Panel>
        {actionData?.ok && (
          <p className="rounded-xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-3 text-sm font-bold text-emerald-200">
            Saved — your profile has been updated.
          </p>
        )}
        {actionData && !actionData.ok && actionData.error && (
          <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-3 text-sm font-bold text-rose-200">
            {actionData.error}
          </p>
        )}

        <Form method="post" className="space-y-5" replace>
          <Field label="Display name">
            <input name="name" defaultValue={profile.name} className="editbox w-full" required />
          </Field>

          <Field label="Email address">
            <input
              value={profile.email}
              disabled
              className="editbox w-full cursor-not-allowed opacity-60"
            />
          </Field>

          <Primary type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save changes"}
          </Primary>
        </Form>

        <div className="border-t border-white/10 pt-5 text-sm text-slate-400">
          Need to change your password?{" "}
          <Link to="/forgot-password" className="font-black text-cyan-300 hover:text-yellow-300">
            Reset it here
          </Link>
          .
        </div>
      </Panel>
    </Shell>
  );
}
