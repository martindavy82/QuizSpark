import { env } from "cloudflare:workers";
import { redirect } from "react-router";

import type { Route } from "./+types/share.$slug.play";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { getSharedQuizBySlug } from "../lib/quizzes.server";
import { isUserBlocked } from "../lib/safety.server";
import { getActiveSessionForQuiz, getSessionByIdForUser } from "../lib/sessions.server";
import { QuizStage } from "../components/QuizStage";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `Play ${loaderData.quiz.title} — QuizSpark` : "Play — QuizSpark" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  if (!slug) throw new Response("Not Found", { status: 404 });
  const quiz = await getSharedQuizBySlug(env.DB, slug);
  if (!quiz) throw new Response("Shared quiz not found", { status: 404 });

  const user = await getAppUser(env as unknown as AuthEnv, request);
  if (user && await isUserBlocked(env.DB, user.id, quiz.ownerId)) {
    throw redirect("/account?blocked=1#blocked-users");
  }
  const url = new URL(request.url);
  const requestedSessionId = url.searchParams.get("session");
  const resumeFlag = url.searchParams.get("resume") === "1";

  let activeSession = null;
  if (user) {
    activeSession = requestedSessionId
      ? await getSessionByIdForUser(env.DB, user.id, requestedSessionId)
      : null;
    if (activeSession && activeSession.quizId !== quiz.id) {
      activeSession = null;
    }
    if (!activeSession) {
      activeSession = await getActiveSessionForQuiz(env.DB, user.id, quiz.id);
    }
  }

  return {
    quiz,
    isSignedIn: Boolean(user),
    activeSession,
    autoResume: Boolean((requestedSessionId || resumeFlag) && (activeSession || !user)),
  };
}

export default function PlaySharedQuiz({ loaderData }: Route.ComponentProps) {
  return (
    <QuizStage
      quiz={loaderData.quiz}
      canEdit={false}
      isSignedIn={loaderData.isSignedIn}
      initialActiveSession={loaderData.activeSession}
      autoResume={loaderData.autoResume}
      backTo={`/share/${loaderData.quiz.shareSlug}`}
      backLabel="Shared quiz"
    />
  );
}
