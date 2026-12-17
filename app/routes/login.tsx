import { env } from "cloudflare:workers";
import { useState } from "react";
import { Link, redirect, useNavigate, useRouteLoaderData, useSearchParams } from "react-router";

import type { Route } from "./+types/login";
import { enabledSocialProviders, type AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { signIn } from "../lib/auth.client";
import { AuthField, AuthShell, SocialButtons } from "../components/AuthShell";
import { Turnstile } from "../components/Turnstile";

function safeNext(next: string | null): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "Sign in — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  if (user) {
    throw redirect(next ?? "/");
  }
  return { providers: enabledSocialProviders(env as unknown as AuthEnv) };
}

export default function Login({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const rootData = useRouteLoaderData("root") as { turnstileSiteKey?: string } | undefined;
  const siteKey = rootData?.turnstileSiteKey;
  const [captchaToken, setCaptchaToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    params.get("reset") === "1" ? "Your password has been updated — please sign in." : null,
  );
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (siteKey && !captchaToken) {
      setError("Please complete the verification challenge.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const f = new FormData(e.currentTarget);
    const res = await signIn.email(
      {
        email: String(f.get("email") ?? "").trim(),
        password: String(f.get("password") ?? ""),
      },
      siteKey ? { headers: { "x-captcha-response": captchaToken } } : undefined,
    );

    if (res.error) {
      if (res.error.code === "EMAIL_NOT_VERIFIED") {
        setNotice(
          "Please confirm your email address first — we've just sent you a fresh verification link.",
        );
      } else {
        setError(res.error.message ?? "Invalid email or password.");
      }
      setBusy(false);
      return;
    }

    navigate(next ?? "/");
  }

  return (
    <AuthShell
      eyebrow="QuizSpark Online"
      title="Welcome back"
      intro="Sign in to open your quiz library and question bank."
      footer={
        <>
          New to QuizSpark?{" "}
          <Link to="/register" className="font-black text-cyan-300 hover:text-yellow-300">
            Create an account
          </Link>
        </>
      }
    >
      <SocialButtons providers={loaderData.providers} callbackURL={next ?? "/"} />

      <form onSubmit={onSubmit} className="space-y-4">
        {notice && (
          <p className="rounded-xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-3 text-sm font-bold text-emerald-200">
            {notice}
          </p>
        )}
        {error && (
          <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-3 text-sm font-bold text-rose-200">
            {error}
          </p>
        )}
        <AuthField label="Email address" name="email" type="email" autoComplete="email" required />
        <AuthField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <div className="text-right">
          <Link
            to="/forgot-password"
            className="text-sm font-bold text-slate-400 transition hover:text-cyan-300"
          >
            Forgot password?
          </Link>
        </div>
        <Turnstile siteKey={siteKey} onToken={setCaptchaToken} />
        <button
          type="submit"
          disabled={busy}
          className="h-14 w-full rounded-xl bg-cyan-300 px-6 text-lg font-black text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthShell>
  );
}
