import { env } from "cloudflare:workers";
import { sql } from "drizzle-orm";
import { Form, Link, redirect, useNavigation, useRouteLoaderData } from "react-router";

import type { Route } from "./+types/register";
import { enabledSocialProviders, getAuth, type AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { getDb, schema } from "../lib/db.server";
import { verifyTurnstile } from "../lib/turnstile.server";
import { AuthField, AuthShell, SocialButtons } from "../components/AuthShell";
import { Turnstile } from "../components/Turnstile";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Create account — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  if (user) throw redirect("/");
  return { providers: enabledSocialProviders(env as unknown as AuthEnv) };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");

  if (name.length < 2 || !email || password.length < 8) {
    return {
      error: "Please enter your name, email, and a password of at least 8 characters.",
    };
  }

  const captchaToken = String(form.get("cf-turnstile-response") ?? "");
  if (
    !(await verifyTurnstile(
      env as unknown as Record<string, string | undefined>,
      captchaToken,
      request,
    ))
  ) {
    return { error: "Please complete the verification challenge and try again." };
  }

  const auth = getAuth(env as unknown as AuthEnv);
  const db = getDb(env.DB);

  const [existing] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(sql`lower(${schema.user.email}) = ${email.toLowerCase()}`)
    .limit(1);
  if (existing) {
    return { error: "That email already has an account — please sign in instead." };
  }

  try {
    await auth.api.signUpEmail({
      body: { name, email, password, callbackURL: "/" },
      headers: request.headers,
    });
  } catch {
    return { error: "Something went wrong creating your account. Please try again." };
  }
  return { ok: true as const, email };
}

export default function Register({ loaderData, actionData }: Route.ComponentProps) {
  const nav = useNavigation();
  const busy = nav.state !== "idle";
  const error = actionData && "error" in actionData ? actionData.error : undefined;
  const done = actionData && "ok" in actionData ? actionData : null;
  const rootData = useRouteLoaderData("root") as { turnstileSiteKey?: string } | undefined;

  if (done) {
    return (
      <AuthShell
        eyebrow="Almost ready"
        title="Confirm your email"
        footer={
          <>
            Already confirmed?{" "}
            <Link to="/login" className="font-black text-cyan-300 hover:text-yellow-300">
              Sign in
            </Link>
          </>
        }
      >
        <div className="space-y-4 text-center">
          <p className="text-white">
            We've sent a verification link to{" "}
            <span className="font-black text-cyan-200">{done.email}</span>.
          </p>
          <p className="text-sm leading-relaxed text-slate-300">
            Click the link in that email to confirm your address — you'll be signed straight into
            your QuizSpark library with a sample quiz ready to play.
          </p>
          <p className="text-xs text-slate-400">
            Didn't get it? Check your spam folder, or try signing in to send a fresh link.
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="QuizSpark Online"
      title="Create your account"
      intro="Save quizzes to the cloud, build your question bank, and share quizzes with others."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-black text-cyan-300 hover:text-yellow-300">
            Sign in
          </Link>
        </>
      }
    >
      <SocialButtons providers={loaderData.providers} callbackURL="/" />

      <Form method="post" className="space-y-4">
        {error && (
          <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-3 text-sm font-bold text-rose-200">
            {error}
          </p>
        )}
        <AuthField label="Your name" name="name" autoComplete="name" required />
        <AuthField label="Email address" name="email" type="email" autoComplete="email" required />
        <AuthField
          label="Password (at least 8 characters)"
          name="password"
          type="password"
          autoComplete="new-password"
          required
        />
        <Turnstile siteKey={rootData?.turnstileSiteKey} />
        <button
          type="submit"
          disabled={busy}
          className="h-14 w-full rounded-xl bg-cyan-300 px-6 text-lg font-black text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
        >
          {busy ? "Creating account…" : "Create account"}
        </button>
      </Form>
    </AuthShell>
  );
}
