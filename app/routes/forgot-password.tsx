import { useState } from "react";
import { Link, useRouteLoaderData } from "react-router";

import type { Route } from "./+types/forgot-password";
import { requestPasswordReset } from "../lib/auth.client";
import { AuthField, AuthShell } from "../components/AuthShell";
import { Turnstile } from "../components/Turnstile";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Reset your password — QuizSpark" }];
}

export default function ForgotPassword() {
  const rootData = useRouteLoaderData("root") as { turnstileSiteKey?: string } | undefined;
  const siteKey = rootData?.turnstileSiteKey;
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (siteKey && !captchaToken) {
      setError("Please complete the verification challenge.");
      return;
    }
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    await requestPasswordReset(
      { email, redirectTo: "/reset-password" },
      siteKey ? { headers: { "x-captcha-response": captchaToken } } : undefined,
    ).catch(() => {});
    setSent(true);
    setBusy(false);
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      intro={sent ? undefined : "Enter your email and we'll send you a link to set a new password."}
      footer={
        <>
          Remembered it?{" "}
          <Link to="/login" className="font-black text-cyan-300 hover:text-yellow-300">
            Back to sign in
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="space-y-3 text-center">
          <p className="text-white">
            If that address has an email/password account, we've sent a reset link. Check your inbox
            and spam folder.
          </p>
          <p className="text-sm text-slate-400">
            Signed up with Google? You don't have a separate password — just use{" "}
            <span className="font-bold text-cyan-200">Continue with Google</span> on the sign-in
            page.
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-3 text-sm font-bold text-rose-200">
              {error}
            </p>
          )}
          <AuthField label="Email address" name="email" type="email" autoComplete="email" required />
          <Turnstile siteKey={siteKey} onToken={setCaptchaToken} />
          <button
            type="submit"
            disabled={busy}
            className="h-14 w-full rounded-xl bg-cyan-300 px-6 text-lg font-black text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
          >
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
