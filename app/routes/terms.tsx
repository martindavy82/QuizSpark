import { env } from "cloudflare:workers";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import type { Route } from "./+types/terms";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { Action, Header, Panel, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Terms of Service — QuizSpark" },
    {
      name: "description",
      content: "Terms of Service for using QuizSpark at quizspark.party.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  return { user };
}

export default function Terms({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();

  return (
    <Shell>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />

      <div className="mb-5">
        <Link to="/">
          <Action type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to QuizSpark
          </Action>
        </Link>
      </div>

      <Header
        title="Terms of Service"
        subtitle="Last updated: December 2026 · quizspark.party"
      />

      <Panel>
        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">1. Using QuizSpark</h2>
          <p className="leading-relaxed text-slate-300">
            By creating an account or using QuizSpark (<strong>quizspark.party</strong>), you agree
            to use the service responsibly and lawfully for creating, sharing, and presenting
            quizzes.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">2. Your content &amp; shared quizzes</h2>
          <ul className="list-disc space-y-1.5 pl-6 text-slate-300">
            <li>You retain ownership of all quizzes and questions you create in QuizSpark.</li>
            <li>
              Private quizzes are visible only to your account. If you choose to share a quiz as{" "}
              <strong>Unlisted</strong> or <strong>Public</strong>, you grant other QuizSpark users
              permission to play your quiz and clone a copy into their own library.
            </li>
            <li>
              You are responsible for ensuring any quiz you publish does not infringe copyright or
              contain unlawful, hateful, or inappropriate material. Site administrators may
              unpublish public quizzes that violate these guidelines.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">3. Accounts &amp; backups</h2>
          <p className="leading-relaxed text-slate-300">
            You are responsible for keeping your sign-in credentials secure. QuizSpark includes
            built-in JSON export and library backup tools — we recommend keeping local backups of
            important event quizzes.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">4. Availability</h2>
          <p className="leading-relaxed text-slate-300">
            QuizSpark is provided “as is” without warranty of uninterrupted availability. We do our
            best to keep the service reliable, but we are not liable for any loss arising from
            downtime or data loss.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">5. Contact</h2>
          <p className="leading-relaxed text-slate-300">
            Questions about these terms or about our{" "}
            <Link to="/privacy" className="font-bold text-cyan-300 underline hover:text-yellow-300">
              Privacy Policy
            </Link>{" "}
            can be sent to{" "}
            <a
              href="mailto:support@quizspark.party"
              className="font-bold text-cyan-300 underline hover:text-yellow-300"
            >
              support@quizspark.party
            </a>
            .
          </p>
        </section>
      </Panel>
    </Shell>
  );
}
