import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import type { Route } from "./+types/reset-password";
import { resetPassword } from "../lib/auth.client";
import { AuthField, AuthShell } from "../components/AuthShell";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Choose a new password — QuizSpark" }];
}

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const linkError = params.get("error");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const invalid = !token || !!linkError;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password") ?? "");
    const confirm = String(f.get("confirm") ?? "");
    if (newPassword.length < 8) {
      setError("Please choose a password of at least 8 characters.");
      return;
    }
    if (newPassword !== confirm) {
      setError("Those passwords don't match.");
      return;
    }
    setBusy(true);
    const res = await resetPassword({ newPassword, token: token! });
    if (res.error) {
      setError(
        res.error.message ??
          "That reset link is invalid or has expired — please request a new one.",
      );
      setBusy(false);
      return;
    }
    navigate("/login?reset=1");
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Choose a new password"
      intro={invalid ? undefined : "Set a new password for your QuizSpark account."}
      footer={
        <Link to="/login" className="font-black text-cyan-300 hover:text-yellow-300">
          Back to sign in
        </Link>
      }
    >
      {invalid ? (
        <div className="space-y-5 text-center">
          <p className="text-slate-200">This reset link is invalid or has expired.</p>
          <Link
            to="/forgot-password"
            className="inline-flex h-12 items-center justify-center rounded-xl bg-cyan-300 px-6 font-black text-slate-950 transition hover:bg-yellow-300"
          >
            Request a new link
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 px-4 py-3 text-sm font-bold text-rose-200">
              {error}
            </p>
          )}
          <AuthField
            label="New password (at least 8 characters)"
            name="password"
            type="password"
            autoComplete="new-password"
            required
          />
          <AuthField
            label="Confirm new password"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="h-14 w-full rounded-xl bg-cyan-300 px-6 text-lg font-black text-slate-950 transition hover:bg-yellow-300 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Set new password"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
