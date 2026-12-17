import type { ReactNode } from "react";
import { Link } from "react-router";
import { signIn } from "../lib/auth.client";

/** Shared QuizSpark dark-stage auth shell for /login, /register, password reset. */
export function AuthShell({
  eyebrow,
  title,
  intro,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#07111f] px-6 py-12 text-white sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="block">
            <img
              src="/quizspark-logo.png"
              alt="QuizSpark"
              className="mx-auto h-16 w-auto select-none drop-shadow-[0_0_24px_rgba(56,189,248,.22)]"
            />
          </Link>
          <p className="mt-5 text-xs font-black uppercase tracking-widest text-cyan-300">
            {eyebrow}
          </p>
          <h1 className="mt-2 text-4xl font-black text-white">{title}</h1>
          {intro && <p className="mt-2 text-slate-400">{intro}</p>}
        </div>

        <div className="mt-8 rounded-3xl border border-white/10 bg-slate-900/85 p-7 shadow-2xl">
          {children}
        </div>

        {footer && <p className="mt-6 text-center text-sm text-slate-400">{footer}</p>}
        <p className="mt-8 text-center text-xs text-slate-500">
          <Link to="/privacy" className="transition hover:text-cyan-300">
            Privacy Policy
          </Link>
          {" · "}
          <Link to="/terms" className="transition hover:text-cyan-300">
            Terms of Service
          </Link>
        </p>
      </div>
    </main>
  );
}

export function SocialButtons({
  providers,
  callbackURL,
}: {
  providers: { google: boolean };
  callbackURL: string;
}) {
  if (!providers.google) return null;
  return (
    <div className="mb-5 space-y-4">
      <button
        type="button"
        onClick={() => signIn.social({ provider: "google", callbackURL })}
        className="flex h-13 w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-slate-950/70 px-4 py-3 text-sm font-black text-white transition hover:border-cyan-300/60 hover:bg-yellow-300 hover:text-slate-950"
      >
        <GoogleMark /> Continue with Google
      </button>
      <div className="flex items-center gap-4">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-xs font-black uppercase tracking-widest text-slate-500">or</span>
        <span className="h-px flex-1 bg-white/10" />
      </div>
    </div>
  );
}

export function AuthField({
  label,
  name,
  type = "text",
  autoComplete,
  required,
  defaultValue,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  defaultValue?: string;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-black uppercase tracking-wider text-cyan-200">
        {label}
      </span>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className="editbox w-full"
      />
    </label>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}
