import { env } from "cloudflare:workers";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";

import type { Route } from "./+types/guides";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { Header, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "QuizSpark Guides | Create and Host Quizzes" },
    {
      name: "description",
      content: "Explore QuizSpark guides for AI quiz creation, live audience games, Classic quizzes, remote control and offline use.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  return { user: await getAppUser(env as unknown as AuthEnv, request) };
}

const guides = [
  { to: "/audience-quiz", title: "Host an Audience Party", description: "Let players join and answer on their phones." },
  { to: "/guides/ai-quiz", title: "Create a quiz with AI", description: "Make and check an editable quiz draft." },
  { to: "/guides/classic-quiz", title: "Host a Classic team quiz", description: "Set up a quiz show for two teams." },
  { to: "/guides/remote-control", title: "Use a second-device remote", description: "Control a live quiz from your phone or tablet." },
  { to: "/download", title: "Use QuizSpark offline", description: "Learn what may be available without internet." },
];

export default function GuidesPage({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();

  return (
    <Shell>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />
      <Header title="QuizSpark guides" subtitle="Practical help for creating and hosting your quizzes." />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {guides.map((guide) => (
          <Link
            key={guide.to}
            to={guide.to}
            className="rounded-2xl border border-white/10 bg-slate-900/85 p-6 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <h2 className="text-xl font-black text-white">{guide.title}</h2>
            <p className="mt-2 text-slate-300">{guide.description}</p>
            <span className="mt-4 inline-flex items-center gap-2 font-black text-cyan-300">
              Read guide <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
