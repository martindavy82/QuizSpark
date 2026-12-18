import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.ai-quiz";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import { getAiQuizEnabled } from "../lib/site-settings.server";
import {
  AI_QUIZ_DAILY_REQUEST_LIMIT,
  AI_QUIZ_DAILY_QUESTION_LIMIT,
  AI_QUIZ_MODEL,
  buildAiQuizMessages,
  buildAiQuizResponseFormat,
  getAiQuizMaxTokens,
  parseAiQuizOutput,
  parseAiQuizRequest,
} from "../lib/ai-quiz";
import { createQuiz } from "../lib/quizzes.server";

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  if (!(await getAiQuizEnabled(env.DB))) {
    return Response.json(
      { error: "AI quiz creation is currently disabled by an administrator." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  let quizRequest;
  try {
    quizRequest = parseAiQuizRequest(body);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid quiz settings." },
      { status: 400 },
    );
  }

  const day = new Date().toISOString().slice(0, 10);
  let reservation: { request_count: number } | null;
  try {
    reservation = await env.DB.prepare(
      `INSERT INTO ai_generation_quota (day, request_count, question_count) VALUES (?, 1, ?)
       ON CONFLICT(day) DO UPDATE SET
         request_count = request_count + 1,
         question_count = question_count + excluded.question_count
       WHERE request_count < ? AND question_count + excluded.question_count <= ?
       RETURNING request_count`,
    )
      .bind(
        day,
        quizRequest.questionCount,
        AI_QUIZ_DAILY_REQUEST_LIMIT,
        AI_QUIZ_DAILY_QUESTION_LIMIT,
      )
      .first<{ request_count: number }>();
  } catch (error) {
    console.error("Could not reserve an AI quiz generation request.", error);
    return Response.json(
      { error: "AI quiz creation is temporarily unavailable." },
      { status: 500 },
    );
  }

  if (!reservation) {
    return Response.json(
      {
        error: `Today's shared QuizSpark AI limit has been reached (${AI_QUIZ_DAILY_REQUEST_LIMIT} attempts or ${AI_QUIZ_DAILY_QUESTION_LIMIT} requested questions). It resets at 00:00 UTC; please try again tomorrow.`,
      },
      { status: 429 },
    );
  }

  let quizInput;
  try {
    const result = await env.AI.run(AI_QUIZ_MODEL, {
      messages: buildAiQuizMessages(quizRequest),
      response_format: buildAiQuizResponseFormat(quizRequest.questionCount),
      max_tokens: getAiQuizMaxTokens(quizRequest.questionCount),
      temperature: 0.6,
    });
    quizInput = parseAiQuizOutput(result.response, quizRequest.questionCount);
  } catch (error) {
    console.error("Workers AI quiz generation failed.", error);
    return Response.json(
      {
        error:
          "AI couldn't create a quiz just now. Its shared daily allowance may be exhausted; it resets at 00:00 UTC.",
      },
      { status: 503 },
    );
  }

  try {
    const quiz = await createQuiz(env.DB, user.id, quizInput);
    return Response.json({ quiz }, { status: 201 });
  } catch (error) {
    console.error("Could not save an AI-generated quiz draft.", error);
    return Response.json(
      { error: "The quiz was generated but could not be saved." },
      { status: 500 },
    );
  }
}
