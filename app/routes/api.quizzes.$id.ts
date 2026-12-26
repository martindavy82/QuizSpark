import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.quizzes.$id";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser, requireApiUser } from "../lib/guards.server";
import { isUserBlocked } from "../lib/safety.server";
import type {
  QuizQuestion,
  QuizVisibility,
  ScoringMode,
  StarterTeam,
  WrongMode,
} from "../lib/quiz";
import {
  cloneQuizForUser,
  deleteQuiz,
  getQuizById,
  incrementPlayCount,
  updateQuiz,
  updateQuizSharing,
} from "../lib/quizzes.server";

export async function action({ request, params }: Route.ActionArgs) {
  const quizId = params.id;
  if (!quizId) return Response.json({ error: "Missing quiz ID." }, { status: 400 });

  if (request.method === "DELETE") {
    const user = await requireApiUser(env as unknown as AuthEnv, request);
    const ok = await deleteQuiz(env.DB, user.id, quizId);
    if (!ok) return Response.json({ error: "Quiz not found." }, { status: 404 });
    return Response.json({ ok: true });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (request.method === "POST") {
    const intent = String(body.intent ?? "");

    if (intent === "record-play") {
      const existing = await getQuizById(env.DB, quizId);
      if (!existing) return Response.json({ error: "Quiz not found." }, { status: 404 });
      const user = await getAppUser(env as unknown as AuthEnv, request);
      if (existing.visibility === "private" && existing.ownerId !== user?.id) {
        return Response.json({ error: "Forbidden." }, { status: 403 });
      }
      await incrementPlayCount(env.DB, quizId);
      return Response.json({ ok: true });
    }

    if (intent === "duplicate" || intent === "clone") {
      const user = await requireApiUser(env as unknown as AuthEnv, request);
      const existing = await getQuizById(env.DB, quizId);
      if (existing && await isUserBlocked(env.DB, user.id, existing.ownerId)) {
        return Response.json({ error: "You have blocked this quiz's creator." }, { status: 403 });
      }
      const quiz = await cloneQuizForUser(env.DB, user.id, quizId);
      if (!quiz) return Response.json({ error: "Quiz not found or private." }, { status: 404 });
      return Response.json({ quiz }, { status: 201 });
    }

    return Response.json({ error: "Unknown intent." }, { status: 400 });
  }

  if (request.method === "PUT" || request.method === "PATCH") {
    const user = await requireApiUser(env as unknown as AuthEnv, request);

    if (body.intent === "share") {
      const vis = String(body.visibility ?? "");
      if (vis !== "private" && vis !== "unlisted" && vis !== "public") {
        return Response.json({ error: "Invalid visibility." }, { status: 400 });
      }
      const result = await updateQuizSharing(
        env.DB,
        user.id,
        quizId,
        vis as QuizVisibility,
        user.role === "admin",
      );
      if (!result.ok) {
        return Response.json({ error: result.error }, { status: 400 });
      }
      return Response.json({ quiz: result.quiz });
    }

    const patch: {
      title?: string;
      description?: string;
      starter?: StarterTeam;
      scoringMode?: ScoringMode;
      fixedPoints?: number;
      wrongMode?: WrongMode;
      questions?: QuizQuestion[];
    } = {};

    if (typeof body.title === "string") patch.title = body.title;
    if (typeof body.description === "string") patch.description = body.description;
    if (body.starter === "blue" || body.starter === "red" || body.starter === "random") {
      patch.starter = body.starter;
    }
    if (body.scoringMode === "standard" || body.scoringMode === "mystery") {
      patch.scoringMode = body.scoringMode;
    }
    if (typeof body.fixedPoints === "number" && Number.isInteger(body.fixedPoints) && body.fixedPoints > 0) {
      patch.fixedPoints = body.fixedPoints;
    }
    if (body.wrongMode === "one" || body.wrongMode === "keep") {
      patch.wrongMode = body.wrongMode;
    }
    if (Array.isArray(body.questions)) {
      patch.questions = body.questions.map((raw) => {
        const q = raw as Record<string, unknown>;
        const rawChoices = Array.isArray(q.choices) ? q.choices : [];
        const idx = q.correctChoiceIndex;
        return {
          id: typeof q.id === "string" ? q.id : "",
          category: typeof q.category === "string" ? q.category : "",
          text: typeof q.text === "string" ? q.text : "",
          choices: [
            typeof rawChoices[0] === "string" ? rawChoices[0] : "",
            typeof rawChoices[1] === "string" ? rawChoices[1] : "",
            typeof rawChoices[2] === "string" ? rawChoices[2] : "",
            typeof rawChoices[3] === "string" ? rawChoices[3] : "",
          ],
          correctChoiceIndex:
            typeof idx === "number" && Number.isInteger(idx) && idx >= 0 && idx <= 3 ? idx : null,
          explanation: typeof q.explanation === "string" ? q.explanation : "",
        };
      });
    }

    const updated = await updateQuiz(env.DB, user.id, quizId, patch);
    if (!updated) return Response.json({ error: "Quiz not found." }, { status: 404 });
    return Response.json({ quiz: updated });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
}
