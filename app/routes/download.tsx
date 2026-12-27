import { env } from "cloudflare:workers";
import { ArrowRight, WifiOff } from "lucide-react";
import { Link } from "react-router";

import type { Route } from "./+types/download";
import type { AuthEnv } from "../lib/auth.server";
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
          <div className="space-y-3 rounded-xl border border-cyan-300/30 bg-cyan-300/10 p-4 text-sm leading-relaxed text-slate-200">
            <p>QuizSpark is also available as a Windows app from the Microsoft Store.</p>
            <a
              href="https://apps.microsoft.com/detail/9nc08x8nvw86?referrer=appbadge&mode=full"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-cyan-300 underline"
            >
              <img
                src="https://get.microsoft.com/images/en-us%20dark.svg"
                alt="Get QuizSpark from Microsoft Store (opens in a new tab)"
                width={200}
                className="h-auto max-w-full"
              />
            </a>
          </div>
        </Card>
      </div>
    </Shell>
  );
}
