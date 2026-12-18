import { describe, expect, it } from "vitest";

import { makeTiles } from "./quiz";
import {
  isValidPartyCommand,
  isValidRemoteCommand,
  parseClientMessage,
  redactStateForRole,
  type LiveRoomState,
} from "./realtime";

const sampleRoomState: LiveRoomState = {
  sessionId: "sess-1",
  quizId: "quiz-1",
  quizTitle: "Assembly Quiz",
  totalQuestions: 3,
  scoringMode: "mystery",
  wrongMode: "keep",
  paused: false,
  historyCount: 2,
  futureCount: 1,
  snapshot: {
    screen: "play",
    teams: {
      blue: { id: "blue", name: "Blue Team", score: 5 },
      red: { id: "red", name: "Red Team", score: 3 },
    },
    activeTeam: "blue",
    questionIndex: 0,
    selectedAnswer: null,
    phase: "answering",
    wrongChoices: [],
    wrongFlash: null,
    tiles: makeTiles(3),
    finaleTileValues: {},
    selectedTileId: null,
    tilePhase: "idle",
    pointsWon: null,
    celebratingTeam: null,
    readyForNext: false,
    scoreBag: [1, 2, 3, 4, 5, 6],
  },
  currentQuestion: {
    index: 0,
    category: "Science",
    text: "Which planet is known as the Red Planet?",
    choices: ["Venus", "Mars", "Jupiter", "Mercury"],
    correctChoiceIndex: 1,
    explanation: "Iron minerals in the soil give Mars its reddish appearance.",
  },
  updatedAt: "2026-12-17T10:00:00.000Z",
};

describe("realtime protocol validation", () => {
  it("accepts valid remote commands and rejects malformed ones", () => {
    expect(isValidRemoteCommand({ action: "selectAnswer", index: 2 })).toBe(true);
    expect(isValidRemoteCommand({ action: "selectAnswer", index: 5 })).toBe(false);
    expect(isValidRemoteCommand({ action: "chooseTile", tileId: "t1" })).toBe(true);
    expect(isValidRemoteCommand({ action: "chooseTile", tileId: "" })).toBe(false);
    expect(isValidRemoteCommand({ action: "nextQuestion" })).toBe(true);
    expect(isValidRemoteCommand({ action: "undo" })).toBe(true);
    expect(isValidRemoteCommand({ action: "redo" })).toBe(true);
    expect(isValidRemoteCommand({ action: "togglePause" })).toBe(true);
    expect(isValidRemoteCommand({ action: "prevQuestion" })).toBe(false);
    expect(isValidRemoteCommand({ action: "deleteEverything" })).toBe(false);
  });

  it("parses valid JSON client frames and ignores invalid JSON", () => {
    expect(parseClientMessage(JSON.stringify({ type: "ping" }))).toEqual({ type: "ping" });
    expect(
      parseClientMessage(
        JSON.stringify({ type: "remote:command", command: { action: "checkAnswer" } }),
      ),
    ).toEqual({ type: "remote:command", command: { action: "checkAnswer" } });
    expect(parseClientMessage("not json")).toBeNull();
    expect(
      parseClientMessage(JSON.stringify({ type: "remote:command", command: { action: "bogus" } })),
    ).toBeNull();
  });

  it("keeps host answer keys for stage/controller and strips them for players while answering", () => {
    const forController = redactStateForRole(sampleRoomState, "controller");
    expect(forController.currentQuestion?.correctChoiceIndex).toBe(1);
    expect(forController.currentQuestion?.explanation).toContain("Iron minerals");

    const forPlayerAnswering = redactStateForRole(sampleRoomState, "player");
    expect(forPlayerAnswering.currentQuestion?.correctChoiceIndex).toBeUndefined();
    expect(forPlayerAnswering.currentQuestion?.explanation).toBeUndefined();

    const forPlayerRevealed = redactStateForRole(
      {
        ...sampleRoomState,
        snapshot: { ...sampleRoomState.snapshot, phase: "scoring" },
      },
      "player",
    );
    expect(forPlayerRevealed.currentQuestion?.correctChoiceIndex).toBe(1);
  });

  it("validates and parses Audience Party commands and player frames", () => {
    expect(isValidPartyCommand({ action: "startQuiz" })).toBe(true);
    expect(isValidPartyCommand({ action: "closeVoting" })).toBe(true);
    expect(isValidPartyCommand({ action: "showLeaderboard" })).toBe(true);
    expect(isValidPartyCommand({ action: "undo" })).toBe(true);
    expect(isValidPartyCommand({ action: "redo" })).toBe(true);
    expect(isValidPartyCommand({ action: "previousQuestion" })).toBe(true);
    expect(isValidPartyCommand({ action: "togglePause" })).toBe(true);
    expect(isValidPartyCommand({ action: "kickPlayer", playerId: "p-123" })).toBe(true);
    expect(isValidPartyCommand({ action: "kickPlayer", playerId: "" })).toBe(false);
    expect(isValidPartyCommand({ action: "invalid" })).toBe(false);

    expect(
      parseClientMessage(JSON.stringify({ type: "player:join", playerId: "p-1", name: "Cosmic Otter" })),
    ).toEqual({ type: "player:join", playerId: "p-1", name: "Cosmic Otter" });

    expect(parseClientMessage(JSON.stringify({ type: "player:vote", choiceIndex: 2 }))).toEqual({
      type: "player:vote",
      choiceIndex: 2,
    });
    expect(parseClientMessage(JSON.stringify({ type: "player:vote", choiceIndex: 7 }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: "player:rename", reroll: true }))).toEqual({
      type: "player:rename",
      reroll: true,
    });
  });
});
