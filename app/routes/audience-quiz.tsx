import { env } from "cloudflare:workers";
import { ArrowRight, Smartphone, Users, Wifi } from "lucide-react";
import { Link } from "react-router";

import type { Route } from "./+types/audience-quiz";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { Card, H, Header, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Host a Live Audience Quiz | QuizSpark" },
    {
      name: "description",
      content:
        "Host a live audience quiz with QuizSpark. Players join on their phones by QR code or room code, answer questions and see the leaderboard.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  return { user: await getAppUser(env as unknown as AuthEnv, request) };
}

export default function AudienceQuizPage({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();

  return (
    <Shell>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />
      <Header
        title="Host a live audience quiz"
        subtitle="Bring everyone into the game with Audience Party: host a quiz on your screen while players answer on their phones."
      />

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <Card className="border-white/10 bg-slate-900/85 p-6">
          <Users className="h-8 w-8 text-cyan-300" aria-hidden="true" />
          <h2 className="mt-4 text-2xl font-black">How to host</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 text-slate-300">
            <li>Sign in or create a free account, then create a quiz or choose a shared quiz.</li>
            <li>Play the quiz and select <strong>Audience Party (Live Phones)</strong> under Play mode in Game Setup.</li>
            <li>Choose your settings and select <strong>Open Audience Party lobby</strong>.</li>
            <li>Show players the QR code or four-character room code, then start the quiz when everyone is ready.</li>
          </ol>
        </Card>

        <Card className="border-white/10 bg-slate-900/85 p-6">
          <Smartphone className="h-8 w-8 text-emerald-300" aria-hidden="true" />
          <h2 className="mt-4 text-2xl font-black">How players join</h2>
          <p className="mt-4 text-slate-300">
            Players scan the QR code or visit <Link to="/join" className="font-bold text-cyan-300 underline">quizspark.party/join</Link> and
            enter the room code. They join with a player name and answer on their phones—no player
            account is needed.
          </p>
          <p className="mt-4 text-slate-300">
            The host can choose a question timer or control when voting closes. Players see their
            results and the leaderboard as the game progresses.
          </p>
        </Card>
      </div>

      <Card className="mt-5 border-cyan-300/20 bg-slate-900/85 p-6">
        <h2 className="flex items-center gap-2 text-xl font-black">
          <Wifi className="h-6 w-6 text-cyan-300" aria-hidden="true" /> What you’ll need
        </h2>
        <p className="mt-3 text-slate-300">
          The host needs a free QuizSpark account and a device to present the quiz. Players need
          phones or other devices with a browser. The host and players need an internet connection.
          Audience Party works well for schools, churches, parties and community events.
        </p>
        <div className="mt-5 flex flex-wrap gap-4">
          <Link
            to={loaderData.user ? "/" : "/register"}
            className={`inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 ${H}`}
          >
            {loaderData.user ? "Go to My Library" : "Create free account"} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link to="/explore" className="inline-flex items-center font-black text-cyan-300 hover:text-yellow-300">
            Browse shared quizzes →
          </Link>
        </div>
      </Card>
    </Shell>
  );
}
