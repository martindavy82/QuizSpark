import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { Globe, Library, LogIn, Settings, Shield, User, Users } from "lucide-react";

import type { AppUser } from "../lib/guards.server";

/** Signature QuizSpark bright yellow hover highlight. */
export const H = "transition-colors hover:bg-yellow-300 hover:text-slate-950";

export function Button({
  className = "",
  variant = "default",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "outline" }) {
  const base =
    "inline-flex items-center justify-center rounded-md px-4 py-2 transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer";
  const style =
    variant === "outline" ? "border border-white/15 bg-transparent" : "border border-transparent";
  return <button className={`${base} ${style} ${className}`} {...props} />;
}

export function Card({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-2xl border ${className}`} {...props} />;
}

export function CardContent({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={className} {...props} />;
}

export function Progress({ value = 0, className = "" }: { value?: number; className?: string }) {
  return (
    <div className={`mt-2 overflow-hidden rounded-full bg-white/10 ${className || "h-2"}`}>
      <div
        className="h-full bg-cyan-300 transition-all"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Shell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className="flex min-h-screen flex-col bg-[#07111f] p-6 text-white">
      <div className={`mx-auto w-full flex-1 ${wide ? "max-w-7xl" : "max-w-6xl"}`}>{children}</div>
      <footer
        className={`mx-auto mt-12 flex w-full flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-slate-400 ${
          wide ? "max-w-7xl" : "max-w-6xl"
        }`}
      >
        <p className="font-bold text-slate-400">QuizSpark · Team Quiz Show App</p>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/explore" className="transition hover:text-cyan-300">
            Shared quizzes
          </Link>
          <Link to="/privacy" className="transition hover:text-cyan-300">
            Privacy Policy
          </Link>
          <Link to="/terms" className="transition hover:text-cyan-300">
            Terms of Service
          </Link>
        </div>
      </footer>
    </main>
  );
}

export function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header>
      <p className="font-black uppercase text-cyan-300">QuizSpark</p>
      <h1 className="mt-2 text-5xl font-black">{title}</h1>
      {subtitle && <p className="mt-2 text-slate-400">{subtitle}</p>}
    </header>
  );
}

export function Panel({ children, noMargin }: { children: ReactNode; noMargin?: boolean }) {
  return (
    <Card className={`${noMargin ? "" : "mt-6"} border-white/10 bg-slate-900/85 text-white`}>
      <CardContent className="space-y-5 p-7">{children}</CardContent>
    </Card>
  );
}

export function Primary({
  children,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button
      {...p}
      className={`h-14 bg-cyan-300 px-7 text-lg font-black text-slate-950 ${H} ${className}`}
    >
      {children}
    </Button>
  );
}

export function Action({
  children,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <Button
      {...p}
      variant="outline"
      className={`border-white/10 bg-transparent text-white ${H} ${className}`}
    >
      {children}
    </Button>
  );
}

export function Choice({
  active,
  children,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={`flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border p-3 font-black transition ${
        active ? "border-amber-300 bg-amber-300/15" : "border-white/10 hover:border-cyan-300/40"
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Message({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 rounded-xl border border-white/15 p-4 text-center text-xl font-black text-emerald-100">
      {children}
    </p>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-black uppercase text-cyan-200">{label}</span>
      {children}
    </label>
  );
}

export function Notice({
  ok,
  onClose,
  children,
}: {
  ok: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={`mt-4 rounded-xl border p-4 font-bold ${
        ok
          ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200"
          : "border-rose-300/30 bg-rose-300/10 text-rose-200"
      }`}
    >
      {children}
      <button type="button" onClick={onClose} className="ml-3 cursor-pointer underline">
        Dismiss
      </button>
    </div>
  );
}

export function DeleteDialog({
  title,
  itemName,
  description,
  confirmLabel = "Delete quiz",
  cancel,
  confirm,
}: {
  title: string;
  itemName: string;
  description?: string;
  confirmLabel?: string;
  cancel: () => void;
  confirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/85 p-6">
      <div
        className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7 shadow-2xl"
        role="dialog"
        aria-modal="true"
      >
        <h2 className="text-3xl font-black">{title}</h2>
        <p className="mt-3 text-slate-300">
          You are about to permanently delete <strong className="text-white">{itemName}</strong>.
        </p>
        {description && <p className="mt-2 text-sm text-slate-400">{description}</p>}
        <div className="mt-7 grid grid-cols-2 gap-3">
          <Action type="button" onClick={cancel}>
            Cancel
          </Action>
          <Button
            type="button"
            onClick={confirm}
            className="bg-rose-400 font-black text-slate-950 hover:bg-rose-300"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function SettingsCogButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-white/15 bg-slate-900/90 text-cyan-200 shadow-lg transition hover:border-cyan-300/60 hover:bg-cyan-300/10 focus:outline-none focus:ring-4 focus:ring-cyan-300/20"
      aria-label="Open Settings and About"
      title="Settings and About"
    >
      <Settings className="h-5 w-5" />
    </button>
  );
}

export function TopBar({
  user,
  onOpenSettings,
}: {
  user: AppUser | null;
  onOpenSettings: () => void;
}) {
  const { pathname } = useLocation();
  const linkCls = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-black transition ${
      active
        ? "border-cyan-300/60 bg-cyan-300/15 text-cyan-200"
        : "border-white/10 bg-slate-900/70 text-slate-200 hover:border-cyan-300/40 hover:bg-yellow-300 hover:text-slate-950"
    }`;

  return (
    <nav className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/75 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/" className="mr-2 flex items-center gap-2.5">
          <img
            src="/quizspark-logo.png"
            alt="QuizSpark"
            className="h-9 w-auto select-none"
          />
        </Link>
        <Link to="/" className={linkCls(pathname === "/")}>
          <Library className="h-4 w-4" />
          {user ? "My library" : "Home"}
        </Link>
        <Link to="/explore" className={linkCls(pathname.startsWith("/explore"))}>
          <Globe className="h-4 w-4" />
          Shared quizzes
        </Link>
        <Link to="/join" className={linkCls(pathname.startsWith("/join"))}>
          <Users className="h-4 w-4" />
          Join room
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {user ? (
          <>
            {user.role === "admin" && (
              <Link to="/admin" className={linkCls(pathname.startsWith("/admin"))}>
                <Shield className="h-4 w-4" />
                Admin
              </Link>
            )}
            <Link to="/account" className={linkCls(pathname.startsWith("/account"))}>
              <User className="h-4 w-4" />
              {user.name}
            </Link>
          </>
        ) : (
          <>
            <Link to="/login" className={linkCls(pathname === "/login")}>
              <LogIn className="h-4 w-4" />
              Sign in
            </Link>
            <Link
              to="/register"
              className={`inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-black text-slate-950 ${H}`}
            >
              Create account
            </Link>
          </>
        )}
        <SettingsCogButton onClick={onOpenSettings} />
      </div>
    </nav>
  );
}
