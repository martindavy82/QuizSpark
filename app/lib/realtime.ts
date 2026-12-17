/**
 * Shared real-time protocol types & helpers for QuizSpark's QuizRoom Durable Object.
 *
 * Roles:
 * - "stage":      Authoritative presentation screen (computer/projector)
 * - "controller": Authenticated host remote control (second device / phone)
 * - "player":     Reserved for future unauthenticated Party Mode participants
 */

import type {
  GameSnapshot,
  ScoringMode,
  WrongMode,
} from "./quiz";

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
  /** Only delivered to host roles ("stage" | "controller"), stripped for future "player" role. */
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

export type ClientToRoomMessage =
  | { type: "ping" }
  | { type: "stage:state"; state: LiveRoomState }
  | { type: "remote:command"; command: RemoteCommand };

export type RoomToClientMessage =
  | { type: "pong" }
  | {
      type: "room:welcome";
      role: RoomRole;
      presence: RoomPresence;
      state: LiveRoomState | null;
    }
  | { type: "room:presence"; presence: RoomPresence }
  | { type: "room:state"; state: LiveRoomState; presence: RoomPresence }
  | { type: "remote:command"; command: RemoteCommand }
  | { type: "room:error"; message: string };

/**
 * Redact host-only answer keys before sending live state to unauthenticated
 * Party Mode player sockets (future expansion).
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
  } catch {
    /* ignore malformed frames */
  }
  return null;
}
