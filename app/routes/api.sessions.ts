import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.sessions";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import { normalizePartyConfig, type PlayMode } from "../lib/party";
import type {
  PersistedSessionState,
  ScoringMode,
  StarterTeam,
  TeamId,
  WrongMode,
} from "../lib/quiz";
import { listActiveUserSessions, startQuizSession } from "../lib/sessions.server";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  const sessions = await listActiveUserSessions(env.DB, user.id);
  return Response.json({ sessions });
}

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  const user = await requireApiUser(env as unknown as AuthEnv, request);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const quizId = typeof body.quizId === "string" ? body.quizId : "";
  if (!quizId) return Response.json({ error: "Missing quizId." }, { status: 400 });

  const state = body.state as PersistedSessionState | undefined;
  if (!state || !state.snapshot) {
    return Response.json({ error: "Missing session state." }, { status: 400 });
  }

  const starter: StarterTeam =
    body.starter === "blue" || body.starter === "red" || body.starter === "random"
      ? body.starter
      : "random";
  const scoringMode: ScoringMode =
    body.scoringMode === "standard" || body.scoringMode === "mystery"
      ? body.scoringMode
      : "mystery";
  const wrongMode: WrongMode =
    body.wrongMode === "one" || body.wrongMode === "keep" ? body.wrongMode : "keep";
  const activeTeam: TeamId = body.activeTeam === "red" ? "red" : "blue";

  const playMode: PlayMode = body.playMode === "party" ? "party" : "classic";
  const partyConfig =
    playMode === "party" ? normalizePartyConfig(body.partyConfig) : null;

  const session = await startQuizSession(env.DB, user.id, quizId, {
    playMode,
    partyConfig,
    starter,
    scoringMode,
    wrongMode,
    blueTeamName:
      typeof body.blueTeamName === "string" && body.blueTeamName.trim()
        ? body.blueTeamName.trim()
        : "Blue Team",
    redTeamName:
      typeof body.redTeamName === "string" && body.redTeamName.trim()
        ? body.redTeamName.trim()
        : "Red Team",
    activeTeam,
    state,
  });

  if (!session) {
    return Response.json({ error: "Quiz not found or private." }, { status: 404 });
  }
  return Response.json({ session }, { status: 201 });
}
