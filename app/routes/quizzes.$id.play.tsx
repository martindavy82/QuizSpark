import { env } from "cloudflare:workers";

import type { Route } from "./+types/quizzes.$id.play";
import type { AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getQuizById } from "../lib/quizzes.server";
import { getActiveSessionForQuiz, getSessionByIdForUser } from "../lib/sessions.server";
import { QuizStage } from "../components/QuizStage";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `Play ${loaderData.quiz.title} — QuizSpark` : "Play — QuizSpark" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const quizId = params.id;
  if (!quizId) throw new Response("Not Found", { status: 404 });
  const quiz = await getQuizById(env.DB, quizId);
  if (!quiz || quiz.ownerId !== user.id) {
    throw new Response("Quiz not found", { status: 404 });
  }

  const url = new URL(request.url);
  const requestedSessionId = url.searchParams.get("session");
  const resumeFlag = url.searchParams.get("resume") === "1";

  let activeSession = requestedSessionId
    ? await getSessionByIdForUser(env.DB, user.id, requestedSessionId)
    : null;
  if (activeSession && activeSession.quizId !== quiz.id) {
    activeSession = null;
  }
  if (!activeSession) {
    activeSession = await getActiveSessionForQuiz(env.DB, user.id, quiz.id);
  }

  return {
    quiz,
    activeSession,
    autoResume: Boolean((requestedSessionId || resumeFlag) && activeSession),
  };
}

export default function PlayOwnedQuiz({ loaderData }: Route.ComponentProps) {
  return (
    <QuizStage
      quiz={loaderData.quiz}
      canEdit={true}
      isSignedIn={true}
      initialActiveSession={loaderData.activeSession}
      autoResume={loaderData.autoResume}
      backTo="/"
      backLabel="Quiz library"
    />
  );
}
