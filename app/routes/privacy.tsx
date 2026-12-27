import { env } from "cloudflare:workers";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import type { Route } from "./+types/privacy";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { Action, Header, Panel, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Privacy Policy — QuizSpark" },
    {
      name: "description",
      content: "How QuizSpark collects, uses, and protects your account and quiz data.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  return { user };
}

export default function Privacy({ loaderData }: Route.ComponentProps) {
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
        title="Privacy Policy"
        subtitle="Last updated: December 2026 · quizspark.party"
      />

      <Panel>
        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">1. What QuizSpark is</h2>
          <p className="leading-relaxed text-slate-300">
            QuizSpark (<strong>quizspark.party</strong>) is an online quiz creation, sharing, and
            live two-team presentation web application for schools, churches, youth groups, clubs,
            and events.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">2. Information we collect</h2>
          <ul className="list-disc space-y-1.5 pl-6 text-slate-300">
            <li>
              <strong>Account details:</strong> Your display name, email address, and (if using
              email/password sign-in) a securely hashed password. If you sign in with Google, we
              receive your basic Google profile information (name, email address, and profile
              picture) via standard OpenID Connect scopes (<code>email</code>, <code>profile</code>,{" "}
              <code>openid</code>).
            </li>
            <li>
              <strong>Quiz content &amp; sessions:</strong> Quizzes, questions, reusable question
              bank entries, audio/display preferences, and active live quiz sessions (team names,
              scores, and progress) that you save to your account.
            </li>
            <li>
              <strong>Reports and blocks:</strong> If you report or block a quiz creator, your
              reason, account details and the shared quiz details are emailed to QuizSpark support.
              Your personal block list is stored with your account.
            </li>
            <li>
              <strong>Session cookies:</strong> Strictly necessary HTTP-only session cookies to keep
              you signed in. We do not use advertising trackers or third-party analytics cookies.
            </li>
            <li>
              <strong>Microsoft Store badge:</strong> When you visit the Offline guide, your browser
              loads the badge image from Microsoft, which receives your IP address as part of that
              request. Selecting the badge opens the Microsoft Store.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">3. How we use your information</h2>
          <ul className="list-disc space-y-1.5 pl-6 text-slate-300">
            <li>To authenticate your account and keep your session secure.</li>
            <li>
              To store and sync your quizzes, question bank, settings, and active game sessions
              across devices.
            </li>
            <li>
              If you use AI quiz creation, to send your topic, audience, difficulty, and question
              count to Cloudflare Workers AI and save the generated quiz as a private draft in your
              library.
            </li>
            <li>
              To display your chosen display name as the author on quizzes you explicitly choose to
              share as Unlisted or Public.
            </li>
            <li>To review reports and hide blocked creators’ shared quizzes from your account.</li>
            <li>
              To send essential transactional emails (email verification and password reset links).
              We never send marketing emails or sell your data.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">4. Service providers</h2>
          <p className="leading-relaxed text-slate-300">
            QuizSpark runs on <strong>Cloudflare Workers &amp; Cloudflare D1</strong> (Western
            Europe region) for hosting and database storage, uses <strong>Resend</strong> to deliver
            verification, password-reset and safety notification emails, and optionally uses{" "}
            <strong>Google OAuth</strong> (only if you choose “Continue with Google”) and{" "}
            <strong>Cloudflare Turnstile</strong> for bot protection. AI quiz requests are processed
            by <strong>Cloudflare Workers AI</strong>.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-2xl font-black text-cyan-200">5. Your choices &amp; data deletion</h2>
          <p className="leading-relaxed text-slate-300">
            You can edit your display name, export all of your quizzes and question bank as JSON,
            change any shared quiz back to Private, unblock users from your account, or delete individual quizzes and banked
            questions at any time inside QuizSpark. To request full deletion of your account and
            associated data, please email{" "}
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
