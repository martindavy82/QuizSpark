import { env } from "cloudflare:workers";
import { ArrowRight, Download, WifiOff } from "lucide-react";
import { Link } from "react-router";

import type { Route } from "./+types/download";
import type { AuthEnv } from "../lib/auth.server";
import { desktopReleasesUrl } from "../lib/desktop-downloads";
import { getAppUser } from "../lib/guards.server";
import { Card, Header, H, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Offline guide — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  return { user: await getAppUser(env as unknown as AuthEnv, request) };
}

export default function DownloadPage({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();

  return (
    <Shell>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />
      <Header
        title="Use QuizSpark in your browser"
        subtitle="You don’t need a desktop download. Some Classic quiz pages may still be available offline after they’ve loaded."
      />
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <Card className="flex flex-col items-start gap-4 border-white/10 bg-slate-900/85 p-6">
          <WifiOff className="h-8 w-8 text-cyan-300" />
          <h2 className="text-2xl font-black">Before you go offline</h2>
          <ol className="list-decimal space-y-2 pl-5 text-slate-300">
            <li>While connected, open QuizSpark in the browser and device you’ll use later.</li>
            <li>Sign in and visit My Library; QuizSpark saves some Classic quiz pages in the background.</li>
            <li>Open the specific quizzes you may need and let them load fully. Test offline access before relying on it.</li>
          </ol>
          <p className="text-sm text-slate-400">
            Offline availability depends on what is still cached in that browser. It is not guaranteed for every quiz.
          </p>
          <Link
            to="/"
            className={`inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 ${H}`}
          >
            Open QuizSpark <ArrowRight className="h-4 w-4" />
          </Link>
        </Card>

        <Card className="flex flex-col items-start gap-4 border-white/10 bg-slate-900/85 p-6">
          <h2 className="text-2xl font-black">What needs internet?</h2>
          <p className="text-slate-300">
            Previously cached Classic quiz pages may still open while you’re offline. Audience Party,
            AI quiz creation, and cloud saving or syncing need an internet connection.
          </p>
          <div className="rounded-xl border border-cyan-300/30 bg-cyan-300/10 p-4 text-sm leading-relaxed text-slate-200">
            QuizSpark is also available as a Windows app from the Microsoft Store.{" "}
            <a
              href="https://apps.microsoft.com/detail/9nc08x8nvw86"
              className="font-bold text-cyan-300 underline hover:text-yellow-300"
            >
              View QuizSpark in the Microsoft Store
            </a>
            .
          </div>
        </Card>
      </div>

      <section className="mt-8 border-t border-white/10 pt-6">
        <h2 className="text-lg font-black text-slate-200">Optional desktop installers</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">
          Desktop installers are not needed to use QuizSpark. They are listed separately on GitHub and
          may show operating-system security warnings. The Windows installer is under review after a
          Microsoft Defender alert; please don’t use older Windows copies. The Mac installer is not
          signed with an Apple Developer certificate.
        </p>
        <a
          href={desktopReleasesUrl}
          className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-cyan-300 underline hover:text-yellow-300"
        >
          View optional installers on GitHub <Download className="h-4 w-4" />
        </a>
      </section>
    </Shell>
  );
}
