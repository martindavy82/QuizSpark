import { env } from "cloudflare:workers";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";

import type { Route } from "./+types/guides.$guide";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { Card, H, Header, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

const guides = {
  "ai-quiz": {
    title: "Create a quiz with AI",
    description: "Learn how to create and check an editable AI quiz draft in QuizSpark.",
    intro: "Start with a topic and let QuizSpark create a private quiz draft that you can edit.",
    steps: [
      "Sign in to your free QuizSpark account and open My Library.",
      "Select Create with AI. Enter a topic and, if you like, describe your audience.",
      "Choose the difficulty and number of questions (2 to 20), then select Create private draft.",
      "Review and edit the questions and answers before playing or sharing your quiz.",
    ],
    note: "AI can make mistakes, so check the answers carefully. A quiz needs at least 2 questions to play. AI creation needs internet, may be unavailable, and has daily limits shared across all users.",
  },
  "classic-quiz": {
    title: "Host a Classic team quiz",
    description: "Set up and host a two-team Classic quiz show with QuizSpark.",
    intro: "Bring two teams together for a quiz show on a screen everyone can see.",
    steps: [
      "Create a quiz in your library or choose a quiz from Shared quizzes, then play it.",
      "In Game Setup, select Classic (2 Teams) under Play mode.",
      "Change the team names if you wish, choose who starts and adjust the game settings.",
      "Select Start quiz and use the on-screen controls to present the questions and run the game.",
    ],
    note: "A free account lets you create and save quizzes. You can also play a shared quiz without signing in. Check the Offline guide before relying on QuizSpark without internet.",
  },
  "remote-control": {
    title: "Use a second-device remote",
    description: "Control a live QuizSpark quiz from a phone or tablet while presenting on another screen.",
    intro: "Present on one device and use your phone or tablet to control the live quiz.",
    steps: [
      "Sign in to QuizSpark on the presenting device and start a Classic quiz or open an Audience Party room.",
      "On the presenter screen, select Remote to show the host remote QR code.",
      "Scan the QR code with your phone or tablet and sign in to the same QuizSpark account if prompted.",
      "Use the remote controls to run the quiz while the presenter screen stays visible to your audience.",
    ],
    note: "Both devices need internet. The host remote is separate from the Audience Party player join code; keep the remote link private.",
  },
} as const;

export async function loader({ request, params }: Route.LoaderArgs) {
  const guide = Object.entries(guides).find(([key]) => key === params.guide)?.[1];
  if (!guide) throw new Response("Not Found", { status: 404 });
  return { guide, user: await getAppUser(env as unknown as AuthEnv, request) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return loaderData
    ? [{ title: `${loaderData.guide.title} | QuizSpark` }, { name: "description", content: loaderData.guide.description }]
    : [{ title: "Guide not found | QuizSpark" }];
}

export default function GuidePage({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();
  const { guide, user } = loaderData;

  return (
    <Shell>
      <TopBar user={user} onOpenSettings={openSettings} />
      <Header title={guide.title} subtitle={guide.intro} />
      <Card className="mt-6 border-white/10 bg-slate-900/85 p-6">
        <h2 className="text-2xl font-black">Step by step</h2>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-slate-300">
          {guide.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </Card>
      <Card className="mt-5 border-cyan-300/20 bg-slate-900/85 p-6">
        <h2 className="text-xl font-black">Good to know</h2>
        <p className="mt-3 text-slate-300">{guide.note}</p>
        <div className="mt-5 flex flex-wrap gap-4">
          <Link
            to={user ? "/" : "/register"}
            className={`inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 ${H}`}
          >
            {user ? "Go to My Library" : "Create free account"} <ArrowRight className="h-4 w-4" />
          </Link>
          <Link to="/explore" className="inline-flex items-center font-black text-cyan-300 hover:text-yellow-300">
            Browse shared quizzes →
          </Link>
        </div>
      </Card>
    </Shell>
  );
}
