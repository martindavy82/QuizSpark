import { and, desc, eq } from "drizzle-orm";

import { getDb, schema } from "./db.server";
import {
  generateJoinCode,
  normalizeJoinCode,
  normalizePartyConfig,
  type PartyConfig,
  type PlayMode,
} from "./party";
import {
  makeTiles,
  uid,
  type PersistedSessionState,
  type QuizSessionData,
  type QuizSessionStatus,
  type QuizSessionSummary,
  type ScoringMode,
  type StarterTeam,
  type TeamId,
  type WrongMode,
} from "./quiz";
import { getQuizById, incrementPlayCount } from "./quizzes.server";

function parseStateJson(
  raw: string,
  row: typeof schema.quizSession.$inferSelect,
): PersistedSessionState {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSessionState>;
    if (parsed && parsed.snapshot && typeof parsed.snapshot === "object") {
      return {
        snapshot: parsed.snapshot,
        history: Array.isArray(parsed.history) ? parsed.history : [],
        future: Array.isArray(parsed.future) ? parsed.future : [],
      };
    }
  } catch {
    /* fallback below */
  }
  return {
    snapshot: {
      screen: row.status === "completed" ? "results" : "play",
      teams: {
        blue: { id: "blue", name: row.blueTeamName, score: row.blueScore },
        red: { id: "red", name: row.redTeamName, score: row.redScore },
      },
      activeTeam: (row.activeTeam as TeamId) || "blue",
      questionIndex: row.questionIndex,
      selectedAnswer: null,
      phase: "answering",
      wrongChoices: [],
      wrongFlash: null,
      tiles: makeTiles(Math.max(2, row.totalQuestions)),
      finaleTileValues: {},
      selectedTileId: null,
      tilePhase: "idle",
      pointsWon: null,
      celebratingTeam: null,
      readyForNext: false,
      scoreBag: [1, 2, 3, 4, 5, 6],
    },
    history: [],
    future: [],
  };
}

function parsePartyConfigJson(raw: string | null | undefined): PartyConfig | null {
  if (!raw) return null;
  try {
    return normalizePartyConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

function mapSummary(
  row: typeof schema.quizSession.$inferSelect,
  quizInfo: { title: string; ownerId: string; shareSlug: string | null },
): QuizSessionSummary {
  const playMode: PlayMode = row.playMode === "party" ? "party" : "classic";
  return {
    id: row.id,
    quizId: row.quizId,
    quizTitle: quizInfo.title,
    quizOwnerId: quizInfo.ownerId,
    quizShareSlug: quizInfo.shareSlug,
    status: (row.status as QuizSessionStatus) || "active",
    playMode,
    joinCode: row.joinCode ?? null,
    partyConfig: playMode === "party" ? parsePartyConfigJson(row.partyConfigJson) : null,
    blueTeamName: row.blueTeamName,
    redTeamName: row.redTeamName,
    blueScore: row.blueScore,
    redScore: row.redScore,
    activeTeam: (row.activeTeam as TeamId) || "blue",
    questionIndex: row.questionIndex,
    totalQuestions: row.totalQuestions,
    startedAt: row.startedAt,
    updatedAt: row.updatedAt,
  };
}

function mapFullSession(
  row: typeof schema.quizSession.$inferSelect,
  quizInfo: { title: string; ownerId: string; shareSlug: string | null },
): QuizSessionData {
  return {
    ...mapSummary(row, quizInfo),
    starter: (row.starter as StarterTeam) || "random",
    scoringMode: (row.scoringMode as ScoringMode) || "mystery",
    wrongMode: (row.wrongMode as WrongMode) || "keep",
    state: parseStateJson(row.stateJson, row),
  };
}

/** List all active sessions for a signed-in host (for cross-device resume on the Library page). */
export async function listActiveUserSessions(
  d1: D1Database,
  hostUserId: string,
): Promise<QuizSessionSummary[]> {
  const db = getDb(d1);
  const rows = await db
    .select({
      session: schema.quizSession,
      quizTitle: schema.quiz.title,
      quizOwnerId: schema.quiz.ownerId,
      quizShareSlug: schema.quiz.shareSlug,
    })
    .from(schema.quizSession)
    .innerJoin(schema.quiz, eq(schema.quizSession.quizId, schema.quiz.id))
    .where(
      and(
        eq(schema.quizSession.hostUserId, hostUserId),
        eq(schema.quizSession.status, "active"),
      ),
    )
    .orderBy(desc(schema.quizSession.updatedAt));

  return rows.map((r) =>
    mapSummary(r.session, {
      title: r.quizTitle,
      ownerId: r.quizOwnerId,
      shareSlug: r.quizShareSlug ?? null,
    }),
  );
}

/** Find the most recent active session for a given user + quiz (for Setup / Editor resume). */
export async function getActiveSessionForQuiz(
  d1: D1Database,
  hostUserId: string,
  quizId: string,
): Promise<QuizSessionData | null> {
  const db = getDb(d1);
  const rows = await db
    .select({
      session: schema.quizSession,
      quizTitle: schema.quiz.title,
      quizOwnerId: schema.quiz.ownerId,
      quizShareSlug: schema.quiz.shareSlug,
    })
    .from(schema.quizSession)
    .innerJoin(schema.quiz, eq(schema.quizSession.quizId, schema.quiz.id))
    .where(
      and(
        eq(schema.quizSession.hostUserId, hostUserId),
        eq(schema.quizSession.quizId, quizId),
        eq(schema.quizSession.status, "active"),
      ),
    )
    .orderBy(desc(schema.quizSession.updatedAt))
    .limit(1);

  if (rows.length === 0) return null;
  const r = rows[0];
  return mapFullSession(r.session, {
    title: r.quizTitle,
    ownerId: r.quizOwnerId,
    shareSlug: r.quizShareSlug ?? null,
  });
}

/** Load a specific session by ID if owned by `hostUserId`. */
export async function getSessionByIdForUser(
  d1: D1Database,
  hostUserId: string,
  sessionId: string,
): Promise<QuizSessionData | null> {
  const db = getDb(d1);
  const rows = await db
    .select({
      session: schema.quizSession,
      quizTitle: schema.quiz.title,
      quizOwnerId: schema.quiz.ownerId,
      quizShareSlug: schema.quiz.shareSlug,
    })
    .from(schema.quizSession)
    .innerJoin(schema.quiz, eq(schema.quizSession.quizId, schema.quiz.id))
    .where(
      and(
        eq(schema.quizSession.id, sessionId),
        eq(schema.quizSession.hostUserId, hostUserId),
      ),
    )
    .limit(1);

  if (rows.length === 0) return null;
  const r = rows[0];
  return mapFullSession(r.session, {
    title: r.quizTitle,
    ownerId: r.quizOwnerId,
    shareSlug: r.quizShareSlug ?? null,
  });
}

/** Start a brand-new live session in D1 (superseding any previous active session for this quiz). */
export async function startQuizSession(
  d1: D1Database,
  hostUserId: string,
  quizId: string,
  input: {
    playMode?: PlayMode;
    partyConfig?: PartyConfig | null;
    starter: StarterTeam;
    scoringMode: ScoringMode;
    wrongMode: WrongMode;
    blueTeamName: string;
    redTeamName: string;
    activeTeam: TeamId;
    state: PersistedSessionState;
  },
): Promise<QuizSessionData | null> {
  const quiz = await getQuizById(d1, quizId);
  if (!quiz) return null;
  if (quiz.ownerId !== hostUserId && quiz.visibility === "private") {
    return null;
  }

  const db = getDb(d1);
  const now = new Date().toISOString();

  // Supersede any existing active session for this user + quiz
  await db
    .update(schema.quizSession)
    .set({ status: "abandoned", updatedAt: now })
    .where(
      and(
        eq(schema.quizSession.hostUserId, hostUserId),
        eq(schema.quizSession.quizId, quizId),
        eq(schema.quizSession.status, "active"),
      ),
    );

  const playMode: PlayMode = input.playMode === "party" ? "party" : "classic";
  let joinCode: string | null = null;
  let partyConfigJson: string | null = null;

  if (playMode === "party") {
    partyConfigJson = JSON.stringify(normalizePartyConfig(input.partyConfig));
    for (let attempt = 0; attempt < 25; attempt++) {
      const candidate = generateJoinCode();
      const [collision] = await db
        .select({ id: schema.quizSession.id })
        .from(schema.quizSession)
        .where(
          and(
            eq(schema.quizSession.joinCode, candidate),
            eq(schema.quizSession.status, "active"),
          ),
        )
        .limit(1);
      if (!collision) {
        joinCode = candidate;
        break;
      }
    }
    if (!joinCode) joinCode = generateJoinCode();
  }

  const id = uid("sess");
  const snap = input.state.snapshot;
  // Cap undo/redo stacks to last 80 snapshots to keep D1 rows compact and snappy
  const trimmedState: PersistedSessionState = {
    snapshot: snap,
    history: input.state.history.slice(-80),
    future: (input.state.future ?? []).slice(-80),
  };

  await db.insert(schema.quizSession).values({
    id,
    quizId,
    hostUserId,
    status: "active",
    playMode,
    joinCode,
    partyConfigJson,
    blueTeamName: input.blueTeamName || "Blue Team",
    redTeamName: input.redTeamName || "Red Team",
    blueScore: snap.teams.blue.score,
    redScore: snap.teams.red.score,
    activeTeam: input.activeTeam,
    starter: input.starter,
    scoringMode: input.scoringMode,
    wrongMode: input.wrongMode,
    questionIndex: snap.questionIndex,
    totalQuestions: quiz.questions.length,
    stateJson: JSON.stringify(trimmedState),
    startedAt: now,
    updatedAt: now,
    completedAt: null,
  });

  await incrementPlayCount(d1, quizId);
  return getSessionByIdForUser(d1, hostUserId, id);
}

export type PublicPartyRoomInfo = {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  joinCode: string;
  status: QuizSessionStatus;
  partyConfig: PartyConfig;
  totalQuestions: number;
};

/**
 * Public lookup for unauthenticated audience participants joining via short room code.
 * Returns only safe room metadata (never question text or answers).
 */
export async function getActivePartySessionByJoinCode(
  d1: D1Database,
  rawCode: string,
): Promise<PublicPartyRoomInfo | null> {
  const code = normalizeJoinCode(rawCode);
  if (code.length < 4) return null;

  const db = getDb(d1);
  const rows = await db
    .select({
      session: schema.quizSession,
      quizTitle: schema.quiz.title,
    })
    .from(schema.quizSession)
    .innerJoin(schema.quiz, eq(schema.quizSession.quizId, schema.quiz.id))
    .where(
      and(
        eq(schema.quizSession.joinCode, code),
        eq(schema.quizSession.playMode, "party"),
        eq(schema.quizSession.status, "active"),
      ),
    )
    .orderBy(desc(schema.quizSession.updatedAt))
    .limit(1);

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    sessionId: r.session.id,
    quizId: r.session.quizId,
    quizTitle: r.quizTitle,
    joinCode: r.session.joinCode || code,
    status: (r.session.status as QuizSessionStatus) || "active",
    partyConfig: parsePartyConfigJson(r.session.partyConfigJson) ?? normalizePartyConfig(null),
    totalQuestions: r.session.totalQuestions,
  };
}

/** Persist live progress, running scores, tiles, and undo history to D1. */
export async function updateQuizSession(
  d1: D1Database,
  hostUserId: string,
  sessionId: string,
  patch: {
    status?: QuizSessionStatus;
    state: PersistedSessionState;
    totalQuestions?: number;
  },
): Promise<QuizSessionData | null> {
  const db = getDb(d1);
  const [existing] = await db
    .select()
    .from(schema.quizSession)
    .where(
      and(
        eq(schema.quizSession.id, sessionId),
        eq(schema.quizSession.hostUserId, hostUserId),
      ),
    )
    .limit(1);
  if (!existing) return null;

  const now = new Date().toISOString();
  const snap = patch.state.snapshot;
  const trimmedState: PersistedSessionState = {
    snapshot: snap,
    history: patch.state.history.slice(-80),
    future: (patch.state.future ?? []).slice(-80),
  };
  const nextStatus: QuizSessionStatus =
    patch.status ?? (snap.screen === "results" ? "completed" : "active");

  await db
    .update(schema.quizSession)
    .set({
      status: nextStatus,
      blueTeamName: snap.teams.blue.name || "Blue Team",
      redTeamName: snap.teams.red.name || "Red Team",
      blueScore: snap.teams.blue.score,
      redScore: snap.teams.red.score,
      activeTeam: snap.activeTeam,
      questionIndex: snap.questionIndex,
      ...(patch.totalQuestions !== undefined ? { totalQuestions: patch.totalQuestions } : {}),
      stateJson: JSON.stringify(trimmedState),
      updatedAt: now,
      completedAt: nextStatus === "completed" ? existing.completedAt || now : null,
    })
    .where(eq(schema.quizSession.id, sessionId));

  return getSessionByIdForUser(d1, hostUserId, sessionId);
}

/** Abandon/dismiss an active session so it no longer shows in Resume lists. */
export async function abandonQuizSession(
  d1: D1Database,
  hostUserId: string,
  sessionId: string,
): Promise<boolean> {
  const db = getDb(d1);
  const [existing] = await db
    .select({ id: schema.quizSession.id })
    .from(schema.quizSession)
    .where(
      and(
        eq(schema.quizSession.id, sessionId),
        eq(schema.quizSession.hostUserId, hostUserId),
      ),
    )
    .limit(1);
  if (!existing) return false;
  await db
    .update(schema.quizSession)
    .set({ status: "abandoned", updatedAt: new Date().toISOString() })
    .where(eq(schema.quizSession.id, sessionId));
  return true;
}
