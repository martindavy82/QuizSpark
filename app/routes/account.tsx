import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { Form, Link, useNavigation } from "react-router";
import { ArrowLeft, CheckCircle2, KeyRound, LogOut, Shield } from "lucide-react";

import type { Route } from "./+types/account";
import { getAuth, type AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getDb, schema } from "../lib/db.server";
import { signOut } from "../lib/auth.client";
import { clearOfflineUserCache } from "../lib/offline.client";
import { listBlockedUsers, unblockUser } from "../lib/safety.server";
import { Action, Field, Header, Panel, Primary, Shell } from "../components/quizspark-ui";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Account & Sign-in — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const db = getDb(env.DB);
  const accounts = await db
    .select({
      providerId: schema.account.providerId,
      password: schema.account.password,
    })
    .from(schema.account)
    .where(eq(schema.account.userId, user.id));

  const hasPassword = accounts.some((a) => a.providerId === "credential" && Boolean(a.password));
  const hasGoogle = accounts.some((a) => a.providerId === "google");
  const blockedUsers = await listBlockedUsers(env.DB, user.id);

  return {
    profile: {
      name: user.name,
      email: user.email,
      role: user.role,
    },
    hasPassword,
    hasGoogle,
    blockedUsers,
    blockedLink: new URL(request.url).searchParams.has("blocked"),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "update-profile");

  if (intent === "unblock-user") {
    if (request.headers.get("origin") !== new URL(request.url).origin) {
      return { section: "blocked" as const, ok: false as const, message: "Invalid request origin." };
    }
    const blockedId = form.get("blockedId");
    if (typeof blockedId !== "string" || !blockedId) {
      return { section: "blocked" as const, ok: false as const, message: "User not found." };
    }
    await unblockUser(env.DB, user.id, blockedId);
    return { section: "blocked" as const, ok: true as const, message: "User unblocked." };
  }

  if (intent === "ack-admin-notice") {
    await getDb(env.DB)
      .update(schema.adminNotice)
      .set({ acknowledgedAt: new Date().toISOString() })
      .where(eq(schema.adminNotice.userId, user.id));
    return { section: "profile" as const, ok: true as const, message: "Message acknowledged." };
  }

  if (intent === "update-profile") {
    const name = String(form.get("name") ?? "").trim();
    if (name.length < 2) {
      return {
        section: "profile" as const,
        ok: false as const,
        message: "Please enter a name of at least 2 characters.",
      };
    }

    await getDb(env.DB)
      .update(schema.user)
      .set({ name, updatedAt: new Date() })
      .where(eq(schema.user.id, user.id));

    return {
      section: "profile" as const,
      ok: true as const,
      message: "Saved — your profile has been updated.",
    };
  }

  if (intent === "set-password") {
    const newPassword = String(form.get("newPassword") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (newPassword.length < 8) {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Please choose a password of at least 8 characters.",
      };
    }
    if (newPassword !== confirmPassword) {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Those passwords don't match.",
      };
    }

    const auth = getAuth(env as unknown as AuthEnv);
    try {
      await auth.api.setPassword({
        body: { newPassword },
        headers: request.headers,
      });
    } catch (error) {
      const msg =
        error instanceof Error && error.message
          ? error.message
          : "Could not set a password on this account. Please try again.";
      return { section: "password" as const, ok: false as const, message: msg };
    }

    return {
      section: "password" as const,
      ok: true as const,
      message:
        "Password added! You can now sign in with your email and password on any computer, and Google sign-in continues to work as before.",
    };
  }

  if (intent === "change-password") {
    const currentPassword = String(form.get("currentPassword") ?? "");
    const newPassword = String(form.get("newPassword") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (!currentPassword) {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Please enter your current password.",
      };
    }
    if (newPassword.length < 8) {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Your new password must be at least 8 characters.",
      };
    }
    if (newPassword !== confirmPassword) {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Your new passwords don't match.",
      };
    }

    const auth = getAuth(env as unknown as AuthEnv);
    try {
      await auth.api.changePassword({
        body: {
          currentPassword,
          newPassword,
          revokeOtherSessions: false,
        },
        headers: request.headers,
      });
    } catch {
      return {
        section: "password" as const,
        ok: false as const,
        message: "Your current password was incorrect. Please try again.",
      };
    }

    return {
      section: "password" as const,
      ok: true as const,
      message: "Your password has been updated.",
    };
  }

  return { section: "profile" as const, ok: false as const, message: "Unknown action." };
}

export default function Account({ loaderData, actionData }: Route.ComponentProps) {
  const { profile, hasPassword, hasGoogle, blockedUsers, blockedLink } = loaderData;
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
              await clearOfflineUserCache();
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
        subtitle="Manage your profile and sign-in methods so you can access your QuizSpark library from any device."
      />

      <Panel>
        <h2 className="text-2xl font-black text-cyan-200">Profile</h2>
        {actionData?.section === "profile" && (
          <p
            className={`rounded-xl border px-4 py-3 text-sm font-bold ${
              actionData.ok
                ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200"
                : "border-rose-300/30 bg-rose-300/10 text-rose-200"
            }`}
          >
            {actionData.message}
          </p>
        )}

        <Form method="post" className="space-y-5" replace>
          <input type="hidden" name="intent" value="update-profile" />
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
      </Panel>

      <Panel>
        <div id="blocked-users" className="space-y-4">
          <h2 className="text-2xl font-black text-cyan-200">Blocked users</h2>
          <p className="text-sm text-slate-400">
            Their shared quizzes are hidden from your account while online. Previously copied quizzes
            and older pages saved offline may still be visible. Blocking does not affect other users.
          </p>
          {blockedLink && actionData?.section !== "blocked" && (
            <p className="text-amber-200">You have blocked the creator of that quiz.</p>
          )}
          {actionData?.section === "blocked" && (
            <p role="status" className={actionData.ok ? "text-emerald-200" : "text-rose-200"}>
              {actionData.message}
            </p>
          )}
          {blockedUsers.length === 0 ? (
            <p className="text-slate-400">You haven’t blocked anyone.</p>
          ) : blockedUsers.map((blocked) => (
            <Form key={blocked.id} method="post" className="flex items-center justify-between gap-3" replace>
              <input type="hidden" name="intent" value="unblock-user" />
              <input type="hidden" name="blockedId" value={blocked.id} />
              <span className="font-bold text-white">{blocked.name}</span>
              <Action type="submit" disabled={busy}>Unblock</Action>
            </Form>
          ))}
        </div>
      </Panel>

      <Panel>
        <div id="password" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-2xl font-black text-cyan-200">
                <KeyRound className="h-6 w-6" /> Sign-in methods &amp; password
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {hasPassword
                  ? "You can sign in with your email and password on any computer."
                  : "You currently sign in with Google. Add a password so you can also sign in on a presenter computer where you aren't logged into Google — Google sign-in will continue to work too."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasGoogle && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/40 bg-emerald-300/10 px-3 py-1 text-xs font-black text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Google connected
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${
                  hasPassword
                    ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                    : "border-amber-300/35 bg-amber-300/10 text-amber-200"
                }`}
              >
                {hasPassword ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Password enabled
                  </>
                ) : (
                  "No password set"
                )}
              </span>
            </div>
          </div>

          {actionData?.section === "password" && (
            <p
              className={`rounded-xl border px-4 py-3 text-sm font-bold ${
                actionData.ok
                  ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200"
                  : "border-rose-300/30 bg-rose-300/10 text-rose-200"
              }`}
            >
              {actionData.message}
            </p>
          )}

          {!hasPassword ? (
            <Form method="post" className="space-y-4" replace>
              <input type="hidden" name="intent" value="set-password" />
              <Field label="Create password (at least 8 characters)">
                <input
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className="editbox w-full"
                  placeholder="Choose a password for QuizSpark"
                />
              </Field>
              <Field label="Confirm password">
                <input
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className="editbox w-full"
                  placeholder="Re-enter your password"
                />
              </Field>
              <Primary type="submit" disabled={busy}>
                {busy ? "Setting password…" : "Add password to account"}
              </Primary>
            </Form>
          ) : (
            <Form method="post" className="space-y-4" replace>
              <input type="hidden" name="intent" value="change-password" />
              <Field label="Current password">
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="editbox w-full"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="New password (at least 8 characters)">
                  <input
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    className="editbox w-full"
                  />
                </Field>
                <Field label="Confirm new password">
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    className="editbox w-full"
                  />
                </Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <Primary type="submit" disabled={busy}>
                  {busy ? "Updating…" : "Change password"}
                </Primary>
                <Link
                  to="/forgot-password"
                  className="text-sm font-black text-cyan-300 hover:text-yellow-300"
                >
                  Forgot current password?
                </Link>
              </div>
            </Form>
          )}
        </div>
      </Panel>
    </Shell>
  );
}
