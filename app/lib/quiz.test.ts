import { describe, expect, it } from "vitest";

import {
  SAMPLE_QUESTIONS,
  buildLibraryBackupExport,
  buildQuestionBankBackupExport,
  buildSingleQuizExport,
  chooseBalancedOrdinaryScore,
  computeFinaleTileValues,
  isLikelyDuplicate,
  isQuizPlayable,
  makeShareSlug,
  makeTileLabel,
  makeTiles,
  normalizeBankText,
  normalizeRestoredSnapshot,
  parseLibraryBackupImport,
  parseQuestionBankBackup,
  parseSingleQuizImport,
  questionProblems,
  quizPlayabilityProblems,
  type BankQuestion,
  type GameSnapshot,
  type Quiz,
} from "./quiz";

function makeTestQuiz(): Quiz {
  const now = "2026-12-16T12:00:00.000Z";
  return {
    id: "quiz-1",
    ownerId: "user-1",
    title: "Assembly Quiz",
    description: "Test quiz",
    questions: SAMPLE_QUESTIONS.map((q, i) => ({ ...q, id: `q-${i}` })),
    starter: "random",
    scoringMode: "mystery",
    fixedPoints: 1,
    wrongMode: "keep",
    visibility: "private",
    shareSlug: null,
    playCount: 0,
    cloneCount: 0,
    publishedAt: null,
    createdAt: now,
    editedAt: now,
  };
}

describe("question validation", () => {
  it("accepts complete questions and flags missing fields or duplicate answers", () => {
    const valid = { ...SAMPLE_QUESTIONS[0], id: "q1" };
    expect(questionProblems(valid)).toEqual([]);

    const missing = {
      id: "q2",
      category: "",
      text: "  ",
      choices: ["A", "", "a", "D"] as [string, string, string, string],
      correctChoiceIndex: null,
      explanation: "",
    };
    const issues = questionProblems(missing);
    expect(issues).toContain("Add the question wording");
    expect(issues).toContain("Fill in answer B");
    expect(issues).toContain("Make each answer different");
    expect(issues).toContain("Choose the correct answer");
  });

  it("checks full quiz playability", () => {
    const q = makeTestQuiz();
    expect(isQuizPlayable(q)).toBe(true);
    expect(isQuizPlayable({ ...q, title: "   " })).toBe(false);
    expect(isQuizPlayable({ ...q, questions: q.questions.slice(0, 1) })).toBe(false);
  });

  it("explains each requirement preventing a quiz from being played", () => {
    const quiz = makeTestQuiz();
    const incompleteQuestion = {
      ...quiz.questions[0],
      choices: ["A", "", "C", "D"] as [string, string, string, string],
      correctChoiceIndex: null,
    };

    expect(
      quizPlayabilityProblems({
        ...quiz,
        title: " ",
        questions: [incompleteQuestion],
      }),
    ).toEqual([
      "Add a quiz title.",
      "Add at least two questions (currently 1).",
      "Question 1: Fill in answer B; Mark the correct answer by clicking its letter.",
    ]);
  });
});

describe("true or false questions", () => {
  const trueFalse = {
    id: "tf",
    category: "",
    text: "The Sun is a star.",
    choices: ["True", "False", "", ""] as [string, string, string, string],
    correctChoiceIndex: 0,
    explanation: "",
  };

  it("needs only True or False marked as correct", () => {
    expect(questionProblems(trueFalse)).toEqual([]);
    expect(questionProblems({ ...trueFalse, correctChoiceIndex: 2 })).toEqual([
      "Choose the correct answer",
    ]);
  });

  it("can be restored from a question bank backup", () => {
    const backup = buildQuestionBankBackupExport([
      { ...trueFalse, savedAt: "2026-12-16T12:00:00.000Z" },
    ]);
    const [restored] = parseQuestionBankBackup(backup.payload);
    expect(restored.choices).toEqual(trueFalse.choices);
    expect(restored.correctChoiceIndex).toBe(0);
  });
});

describe("question bank helpers", () => {
  it("normalizes whitespace and case for duplicate detection", () => {
    expect(normalizeBankText("  What is   12 × 8? ")).toBe("what is 12 × 8?");
    const bank = [{ id: "b1", text: "Which planet is known as the Red Planet?" }];
    expect(
      isLikelyDuplicate(bank, { text: "  which PLANET   is known as the red planet? " }),
    ).toBe(true);
    expect(
      isLikelyDuplicate(bank, { text: "which planet is known as the red planet?" }, "b1"),
    ).toBe(false);
  });
});

describe("mystery tiles and balanced finale scoring", () => {
  it("generates Excel-style labels past Z without ASCII overflow", () => {
    expect(makeTileLabel(0)).toBe("A");
    expect(makeTileLabel(25)).toBe("Z");
    expect(makeTileLabel(26)).toBe("AA");
    expect(makeTileLabel(27)).toBe("AB");

    const tiles = makeTiles(28);
    expect(tiles).toHaveLength(29);
    expect(tiles[25].label).toBe("Z");
    expect(tiles[26].label).toBe("AA");
    expect(tiles[28].label).toBe("AC");
  });

  it("keeps ordinary rounds within ±4 and penultimate round within +2..+5", () => {
    const ordinary = chooseBalancedOrdinaryScore({
      activeScore: 6,
      otherScore: 4,
      questionIndex: 2,
      totalQuestions: 6,
      scoreBag: [5, 6, 2, 1],
      rng: () => 0.1,
    });
    // diff is +2, so only scores 1 or 2 keep |diff + score| <= 4
    expect([1, 2]).toContain(ordinary.score);
    expect(ordinary.nextBag).not.toContain(ordinary.score);

    const penultimate = chooseBalancedOrdinaryScore({
      activeScore: 10,
      otherScore: 10,
      questionIndex: 4,
      totalQuestions: 6,
      scoreBag: [1, 6, 3, 4],
      rng: () => 0.1,
    });
    expect(penultimate.score).toBeGreaterThanOrEqual(2);
    expect(penultimate.score).toBeLessThanOrEqual(5);
  });

  it("creates a 50/50 decisive finale with one losing and one winning value", () => {
    const mapping = computeFinaleTileValues({
      leaderScore: 14,
      trailingScore: 11, // deficit = 3
      availableTileIds: ["t4", "t7"],
      rng: () => 0.25,
    });
    const values = Object.values(mapping).sort((a, b) => a - b);
    expect(values).toHaveLength(2);
    expect(values[0]).toBeLessThan(3);
    expect(values[1]).toBeGreaterThan(3);
  });
});

describe("import / export compatibility", () => {
  it("round-trips single quiz v2 JSON and preserves drafts", () => {
    const quiz = makeTestQuiz();
    const { payload, incompleteCount } = buildSingleQuizExport(quiz);
    expect(incompleteCount).toBe(0);
    expect(payload.format).toBe("quiz-show");
    expect(payload.version).toBe(2);

    const parsed = parseSingleQuizImport(payload);
    expect(parsed.title).toBe(quiz.title);
    expect(parsed.questions).toHaveLength(3);
    expect(parsed.questions[1].correctChoiceIndex).toBe(2);
  });

  it("round-trips full library backup v1 JSON", () => {
    const quiz = makeTestQuiz();
    const { payload } = buildLibraryBackupExport([quiz]);
    const restored = parseLibraryBackupImport(payload);
    expect(restored).toHaveLength(1);
    expect(restored[0].title).toBe("Assembly Quiz");
  });

  it("round-trips question bank backup v1 JSON and rejects duplicates", () => {
    const bank: BankQuestion[] = [
      {
        id: "b1",
        text: "What is 2 + 2?",
        choices: ["3", "4", "5", "6"],
        correctChoiceIndex: 1,
        category: "Maths",
        explanation: "2 plus 2 is 4.",
        savedAt: "2026-12-16T12:00:00.000Z",
      },
    ];
    const { payload } = buildQuestionBankBackupExport(bank);
    const restored = parseQuestionBankBackup(payload);
    expect(restored).toHaveLength(1);
    expect(restored[0].text).toBe("What is 2 + 2?");

    expect(() =>
      parseQuestionBankBackup({
        ...payload,
        questions: [...payload.questions, { ...payload.questions[0] }],
      }),
    ).toThrow(/duplicate wording/i);
  });

  it("creates URL-safe share slugs", () => {
    const slug = makeShareSlug("Youth Group Friday Night Quiz!");
    expect(slug).toMatch(/^youth-group-friday-night-quiz-[a-z0-9]+$/);
  });
});

describe("persistent session snapshot normalization", () => {
  const baseSnap: GameSnapshot = {
    screen: "play",
    teams: {
      blue: { id: "blue", name: "Blue Team", score: 11 },
      red: { id: "red", name: "Red Team", score: 9 },
    },
    activeTeam: "blue",
    questionIndex: 2,
    selectedAnswer: 1,
    phase: "answering",
    wrongChoices: [],
    wrongFlash: null,
    tiles: makeTiles(4),
    finaleTileValues: {},
    selectedTileId: null,
    tilePhase: "idle",
    pointsWon: null,
    celebratingTeam: null,
    readyForNext: false,
    scoreBag: [2, 4, 6],
  };

  it("clears mid-animation wrongFlash and keeps running scores intact", () => {
    const restored = normalizeRestoredSnapshot(
      { ...baseSnap, wrongFlash: 0, wrongChoices: [2] },
      4,
      "mystery",
    );
    expect(restored.wrongFlash).toBeNull();
    expect(restored.wrongChoices).toEqual([2, 0]);
    expect(restored.selectedAnswer).toBeNull();
    expect(restored.teams.blue.score).toBe(11);
    expect(restored.teams.red.score).toBe(9);
  });

  it("advances mid-transition correct phase to an interactive checkpoint", () => {
    const mysteryRestored = normalizeRestoredSnapshot(
      { ...baseSnap, phase: "correct" },
      4,
      "mystery",
    );
    expect(mysteryRestored.phase).toBe("tiles");
    expect(mysteryRestored.tilePhase).toBe("idle");

    const standardRestored = normalizeRestoredSnapshot(
      { ...baseSnap, phase: "correct" },
      4,
      "standard",
    );
    expect(standardRestored.phase).toBe("scoring");
    expect(standardRestored.readyForNext).toBe(true);
  });

  it("clamps questionIndex if questions were removed while editing", () => {
    const restored = normalizeRestoredSnapshot(
      { ...baseSnap, questionIndex: 9, phase: "tiles", tilePhase: "points" },
      3,
      "mystery",
    );
    expect(restored.questionIndex).toBe(2);
    expect(restored.phase).toBe("scoring");
    expect(restored.readyForNext).toBe(true);
  });
});
