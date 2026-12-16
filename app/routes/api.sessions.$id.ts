import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.sessions.$id";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import type { PersistedSessionState, QuizSessionStatus } from "../lib/quiz";
import {
  abandonQuizSession,
  getSessionByIdForUser,
  updateQuizSession,
} from "../lib/sessions.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  const id = params.id;
  if (!id) return Response.json({ error: "Missing session ID." }, { status: 400 });
  const session = await getSessionByIdForUser(env.DB, user.id, id);
  if (!session) return Response.json({ error: "Session not found." }, { status: 404 });
  return Response.json({ session });
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  const id = params.id;
  if (!id) return Response.json({ error: "Missing session ID." }, { status: 400 });

  if (request.method === "DELETE") {
    const ok = await abandonQuizSession(env.DB, user.id, id);
    if (!ok) return Response.json({ error: "Session not found." }, { status: 404 });
    return Response.json({ ok: true });
  }

  if (request.method === "PUT" || request.method === "PATCH" || request.method === "POST") {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    if (body.intent === "abandon") {
      const ok = await abandonQuizSession(env.DB, user.id, id);
      if (!ok) return Response.json({ error: "Session not found." }, { status: 404 });
      return Response.json({ ok: true });
    }

    const state = body.state as PersistedSessionState | undefined;
    if (!state || !state.snapshot) {
      return Response.json({ error: "Missing session state." }, { status: 400 });
    }

    const status: QuizSessionStatus | undefined =
      body.status === "active" || body.status === "completed" || body.status === "abandoned"
        ? body.status
        : undefined;

    const updated = await updateQuizSession(env.DB, user.id, id, {
      status,
      state,
      ...(typeof body.totalQuestions === "number" ? { totalQuestions: body.totalQuestions } : {}),
    });
    if (!updated) return Response.json({ error: "Session not found." }, { status: 404 });
    return Response.json({ session: updated });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
}
