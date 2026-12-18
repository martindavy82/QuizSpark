/**
 * Shared real-time protocol types & helpers for QuizSpark's QuizRoom Durable Object.
 *
 * Roles:
 * - "stage":      Authoritative presentation screen (computer/projector)
 * - "controller": Authenticated host remote control (second device / phone)
 * - "player":     Unauthenticated Audience Party Mode participant (phone/tablet)
 */

import type {
  GameSnapshot,
  ScoringMode,
  WrongMode,
} from "./quiz";
import type {
  PartyConfig,
  PartyQuestionSummary,
  PartyRoomState,
} from "./party";

export type RoomRole = "stage" | "controller" | "player";

export type RoomPresence = {
  stageCount: number;
  controllerCount: number;
  playerCount: number;
};

export type LiveQuestionSummary = {
  index: number;
  category: string;
  text: string;
  choices: [string, string, string, string];
  /** Only delivered to host roles ("stage" | "controller"), stripped for "player" role. */
  correctChoiceIndex?: number | null;
  explanation?: string;
};

export type LiveRoomState = {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  totalQuestions: number;
  scoringMode: ScoringMode;
  wrongMode: WrongMode;
  paused: boolean;
  historyCount: number;
  futureCount: number;
  snapshot: GameSnapshot;
  currentQuestion: LiveQuestionSummary | null;
  updatedAt: string;
};

export type RemoteCommand =
  | { action: "selectAnswer"; index: number }
  | { action: "checkAnswer" }
  | { action: "chooseTile"; tileId: string }
  | { action: "nextQuestion" }
  | { action: "undo" }
  | { action: "redo" }
  | { action: "togglePause" };

export type PartyInitPayload = {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  joinCode: string;
  config: PartyConfig;
  questions: PartyQuestionSummary[];
};

export type PartyCommand =
  | { action: "startQuiz" }
  | { action: "closeVoting" }
  | { action: "showLeaderboard" }
  | { action: "undo" }
  | { action: "redo" }
  | { action: "previousQuestion" }
  | { action: "nextQuestion" }
  | { action: "togglePause" }
  | { action: "finishQuiz" }
  | { action: "restartParty" }
  | { action: "toggleLock" }
  | { action: "kickPlayer"; playerId: string };

export type ClientToRoomMessage =
  | { type: "ping" }
  | { type: "stage:state"; state: LiveRoomState }
  | { type: "remote:command"; command: RemoteCommand }
  | { type: "party:init"; payload: PartyInitPayload }
  | { type: "party:command"; command: PartyCommand }
  | { type: "player:join"; playerId: string; name?: string }
  | { type: "player:rename"; name?: string; reroll?: boolean }
  | { type: "player:vote"; choiceIndex: number };

export type RoomToClientMessage =
  | { type: "pong" }
  | {
      type: "room:welcome";
      role: RoomRole;
      presence: RoomPresence;
      state: LiveRoomState | null;
      partyState?: PartyRoomState | null;
    }
  | { type: "room:presence"; presence: RoomPresence }
  | { type: "room:state"; state: LiveRoomState; presence: RoomPresence }
  | { type: "party:state"; state: PartyRoomState; presence: RoomPresence }
  | { type: "remote:command"; command: RemoteCommand }
  | { type: "player:kicked"; message: string }
  | { type: "room:error"; message: string };

/**
 * Redact host-only answer keys before sending live state to unauthenticated
 * Party Mode player sockets.
 */
export function redactStateForRole(state: LiveRoomState, role: RoomRole): LiveRoomState {
  if (role !== "player" || !state.currentQuestion) return state;
  const { correctChoiceIndex: _c, explanation: _e, ...publicQuestion } = state.currentQuestion;
  const revealAnswer =
    state.snapshot.phase === "correct" ||
    state.snapshot.phase === "incorrect" ||
    state.snapshot.phase === "scoring";
  return {
    ...state,
    currentQuestion: revealAnswer ? state.currentQuestion : publicQuestion,
  };
}

export function isValidRemoteCommand(raw: unknown): raw is RemoteCommand {
  if (!raw || typeof raw !== "object") return false;
  const c = raw as Record<string, unknown>;
  switch (c.action) {
    case "selectAnswer":
      return typeof c.index === "number" && Number.isInteger(c.index) && c.index >= 0 && c.index <= 3;
    case "chooseTile":
      return typeof c.tileId === "string" && c.tileId.length > 0 && c.tileId.length <= 32;
    case "checkAnswer":
    case "nextQuestion":
    case "undo":
    case "redo":
    case "togglePause":
      return true;
    default:
      return false;
  }
}

export function isValidPartyCommand(raw: unknown): raw is PartyCommand {
  if (!raw || typeof raw !== "object") return false;
  const c = raw as Record<string, unknown>;
  switch (c.action) {
    case "startQuiz":
    case "closeVoting":
    case "showLeaderboard":
    case "undo":
    case "redo":
    case "previousQuestion":
    case "nextQuestion":
    case "togglePause":
    case "finishQuiz":
    case "restartParty":
    case "toggleLock":
      return true;
    case "kickPlayer":
      return typeof c.playerId === "string" && c.playerId.length > 0 && c.playerId.length <= 80;
    default:
      return false;
  }
}

export function parseClientMessage(raw: string): ClientToRoomMessage | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.type === "ping") return { type: "ping" };
    if (parsed.type === "remote:command" && isValidRemoteCommand(parsed.command)) {
      return { type: "remote:command", command: parsed.command };
    }
    if (parsed.type === "stage:state" && parsed.state && typeof parsed.state === "object") {
      return { type: "stage:state", state: parsed.state as LiveRoomState };
    }
    if (parsed.type === "party:init" && parsed.payload && typeof parsed.payload === "object") {
      const p = parsed.payload as Record<string, unknown>;
      if (
        typeof p.sessionId === "string" &&
        typeof p.quizId === "string" &&
        typeof p.quizTitle === "string" &&
        typeof p.joinCode === "string" &&
        Array.isArray(p.questions)
      ) {
        return { type: "party:init", payload: p as PartyInitPayload };
      }
      return null;
    }
    if (parsed.type === "party:command" && isValidPartyCommand(parsed.command)) {
      return { type: "party:command", command: parsed.command };
    }
    if (parsed.type === "player:join") {
      const playerId = typeof parsed.playerId === "string" ? parsed.playerId.trim() : "";
      if (!playerId || playerId.length > 80) return null;
      return {
        type: "player:join",
        playerId,
        ...(typeof parsed.name === "string" ? { name: parsed.name } : {}),
      };
    }
    if (parsed.type === "player:rename") {
      return {
        type: "player:rename",
        ...(typeof parsed.name === "string" ? { name: parsed.name } : {}),
        ...(typeof parsed.reroll === "boolean" ? { reroll: parsed.reroll } : {}),
      };
    }
    if (parsed.type === "player:vote") {
      const idx = parsed.choiceIndex;
      if (typeof idx === "number" && Number.isInteger(idx) && idx >= 0 && idx <= 3) {
        return { type: "player:vote", choiceIndex: idx };
      }
      return null;
    }
  } catch {
    /* ignore malformed frames */
  }
  return null;
}
