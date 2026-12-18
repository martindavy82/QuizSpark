import { env } from "cloudflare:workers";
import { useEffect, useState } from "react";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useFetcher,
} from "react-router";
import { eq } from "drizzle-orm";
import { WifiOff } from "lucide-react";

import type { Route } from "./+types/root";
import type { AuthEnv } from "./lib/auth.server";
import { getDb, schema } from "./lib/db.server";
import { getAppUser } from "./lib/guards.server";
import { getUserSettings } from "./lib/quizzes.server";
import { turnstileConfig } from "./lib/turnstile.server";
import { registerServiceWorker } from "./lib/offline.client";
import { SettingsProvider } from "./components/SettingsModal";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", href: "/favicon.png", type: "image/png" },
  { rel: "apple-touch-icon", href: "/favicon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
];

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  const settings = user ? await getUserSettings(env.DB, user.id) : null;
  const [notice] = user
    ? await getDb(env.DB)
        .select({
          message: schema.adminNotice.message,
          acknowledgedAt: schema.adminNotice.acknowledgedAt,
        })
        .from(schema.adminNotice)
        .where(eq(schema.adminNotice.userId, user.id))
        .limit(1)
    : [];
  const { siteKey } = turnstileConfig(env as unknown as Record<string, string | undefined>);
  return {
    user,
    settings,
    adminNotice: notice && !notice.acknowledgedAt ? { message: notice.message } : null,
    turnstileSiteKey: siteKey,
  };
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#07111f" />
        <Meta />
        <Links />
      </head>
      <body className="bg-[#07111f] text-white antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const [offline, setOffline] = useState(false);
  const noticeFetcher = useFetcher();

  useEffect(() => {
    registerServiceWorker();
    setOffline(!navigator.onLine);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  return (
    <SettingsProvider
      initialSettings={loaderData.settings}
      isSignedIn={Boolean(loaderData.user)}
    >
      {loaderData.adminNotice && (
        <aside
          role="alert"
          className="mx-auto mt-3 flex w-[calc(100%-2rem)] max-w-7xl flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300/40 bg-amber-300/10 p-4 text-amber-100"
        >
          <div>
            <p className="font-black">Important message from QuizSpark</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{loaderData.adminNotice.message}</p>
          </div>
          <noticeFetcher.Form method="post" action="/account">
            <input type="hidden" name="intent" value="ack-admin-notice" />
            <button
              type="submit"
              disabled={noticeFetcher.state !== "idle"}
              className="rounded-lg border border-amber-200/40 px-4 py-2 text-sm font-black transition hover:bg-amber-200/20 disabled:opacity-50"
            >
              I’ve read this
            </button>
          </noticeFetcher.Form>
        </aside>
      )}
      {offline && (
        <div className="sticky top-0 z-[80] flex items-center justify-center gap-2 border-b border-amber-300/35 bg-amber-400/15 px-4 py-2 text-center text-xs font-black text-amber-200 backdrop-blur">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          You're offline — cached Classic quiz pages may still open; Audience Party and cloud
          syncing require internet.
        </div>
      )}
      <Outlet />
    </SettingsProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let heading = "Something went wrong";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    heading = error.status === 404 ? "Page not found" : `Error ${error.status}`;
    details =
      error.status === 404
        ? "We couldn't find the quiz or page you were looking for."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#07111f] p-6 text-white">
      <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-slate-900/90 p-8 text-center shadow-2xl">
        <p className="text-sm font-black uppercase tracking-widest text-cyan-300">QuizSpark</p>
        <h1 className="mt-3 text-4xl font-black">{heading}</h1>
        <p className="mt-3 text-slate-300">{details}</p>
        {stack && (
          <pre className="mt-4 max-h-60 overflow-auto rounded-xl bg-slate-950 p-4 text-left text-xs text-rose-200">
            {stack}
          </pre>
        )}
        <div className="mt-7 flex justify-center gap-3">
          <Link
            to="/"
            className="inline-flex h-12 items-center justify-center rounded-xl bg-cyan-300 px-6 font-black text-slate-950 transition hover:bg-yellow-300"
          >
            Back to QuizSpark
          </Link>
        </div>
      </div>
    </main>
  );
}
