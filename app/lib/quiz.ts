/**
 * Pure QuizSpark domain types, validation, import/export compatibility,
 * and balanced mystery / decisive finale scoring algorithms.
 * Safe to run in Cloudflare Workers, browser, and Vitest (Node).
 */

import type { PartyConfig, PlayMode } from "./party";

export type StarterTeam = "blue" | "red" | "random";
export type ScoringMode = "standard" | "mystery";
export type WrongMode = "one" | "keep";
export type QuizVisibility = "private" | "unlisted" | "public";

export type QuizQuestion = {
  id: string;
  category: string;
  text: string;
  choices: [string, string, string, string];
  correctChoiceIndex: number | null;
  explanation: string;
};

export type Quiz = {
  id: string;
  ownerId: string;
  ownerName?: string;
  title: string;
  description: string;
  questions: QuizQuestion[];
  starter: StarterTeam;
  scoringMode: ScoringMode;
  fixedPoints: number;
  wrongMode: WrongMode;
  visibility: QuizVisibility;
  shareSlug: string | null;
  playCount: number;
  cloneCount: number;
  publishedAt: string | null;
  createdAt: string;
  editedAt: string;
};

export type SharedQuizSummary = {
  id: string;
  title: string;
  description: string;
  authorName: string;
  ownerId: string;
  shareSlug: string;
  questionCount: number;
  categories: string[];
  scoringMode: ScoringMode;
  playCount: number;
  cloneCount: number;
  publishedAt: string | null;
  editedAt: string;
};

export type BankQuestion = {
  id: string;
  text: string;
  choices: [string, string, string, string];
  correctChoiceIndex: number;
  category: string;
  explanation: string;
  savedAt: string;
  editedAt?: string | null;
};

export type UserSettingsData = {
  soundEnabled: boolean;
  soundVolume: number; // 0..1
  showWelcome: boolean;
};

export type MysteryTile = {
  id: string;
  label: string;
  used: boolean;
  revealedPoints?: number;
};

export type TeamId = "blue" | "red";
export type TeamState = { id: TeamId; name: string; score: number };
export type TeamsMap = { blue: TeamState; red: TeamState };
export type PlayPhase = "answering" | "correct" | "incorrect" | "tiles" | "scoring";
export type TilePhase = "idle" | "letter" | "points" | "scoring";
export type StageScreen = "setup" | "play" | "results";
export type QuizSessionStatus = "active" | "completed" | "abandoned";

export type GameSnapshot = {
  screen: StageScreen;
  teams: TeamsMap;
  activeTeam: TeamId;
  questionIndex: number;
  selectedAnswer: number | null;
  phase: PlayPhase;
  wrongChoices: number[];
  wrongFlash: number | null;
  tiles: MysteryTile[];
  finaleTileValues: Record<string, number>;
  selectedTileId: string | null;
  tilePhase: TilePhase;
  pointsWon: number | null;
  celebratingTeam: TeamId | null;
  readyForNext: boolean;
  scoreBag: number[];
};

export type PersistedSessionState = {
  snapshot: GameSnapshot;
  history: GameSnapshot[];
  future?: GameSnapshot[];
};

export type QuizSessionSummary = {
  id: string;
  quizId: string;
  quizTitle: string;
  quizOwnerId: string;
  quizShareSlug: string | null;
  status: QuizSessionStatus;
  playMode: PlayMode;
  joinCode: string | null;
  partyConfig: PartyConfig | null;
  blueTeamName: string;
  redTeamName: string;
  blueScore: number;
  redScore: number;
  activeTeam: TeamId;
  questionIndex: number;
  totalQuestions: number;
  startedAt: string;
  updatedAt: string;
};

export type QuizSessionData = QuizSessionSummary & {
  starter: StarterTeam;
  scoringMode: ScoringMode;
  wrongMode: WrongMode;
  state: PersistedSessionState;
};

/**
 * Normalizes a saved game snapshot when resuming (e.g. after a refresh or from
 * another device) so no transient animation or timer state can leave the stage stuck.
 */
export function normalizeRestoredSnapshot(
  raw: GameSnapshot,
  totalQuestions: number,
  scoringMode: ScoringMode,
): GameSnapshot {
  const maxIndex = Math.max(0, totalQuestions - 1);
  const questionIndex = Math.max(0, Math.min(raw.questionIndex, maxIndex));
  let phase: PlayPhase = raw.phase;
  let tilePhase: TilePhase = raw.tilePhase;
  let selectedTileId = raw.selectedTileId;
  let readyForNext = raw.readyForNext;
  let wrongChoices = [...(raw.wrongChoices || [])];
  let selectedAnswer = raw.selectedAnswer;

  // If saved during a wrong-answer red flash, complete the flash cleanly.
  if (raw.wrongFlash !== null && !wrongChoices.includes(raw.wrongFlash)) {
    wrongChoices = [...wrongChoices, raw.wrongFlash];
    selectedAnswer = null;
  }

  // If saved mid-transition after a correct answer, advance to the interactive checkpoint.
  if (phase === "correct") {
    if (scoringMode === "mystery") {
      phase = "tiles";
      tilePhase = "idle";
      selectedTileId = null;
      readyForNext = false;
    } else {
      phase = "scoring";
      readyForNext = true;
    }
  } else if (phase === "tiles" && (tilePhase === "letter" || tilePhase === "points")) {
    // Tile was already selected; move cleanly to scoring checkpoint.
    phase = "scoring";
    tilePhase = "scoring";
    readyForNext = true;
  } else if (phase === "scoring" || phase === "incorrect") {
    readyForNext = true;
  }

  return {
    ...raw,
    screen: raw.screen === "setup" ? "play" : raw.screen,
    questionIndex,
    phase,
    tilePhase,
    selectedTileId,
    selectedAnswer,
    wrongChoices,
    wrongFlash: null,
    celebratingTeam: null,
    readyForNext,
    teams: {
      blue: { id: "blue", name: raw.teams?.blue?.name || "Blue Team", score: Number(raw.teams?.blue?.score) || 0 },
      red: { id: "red", name: raw.teams?.red?.name || "Red Team", score: Number(raw.teams?.red?.score) || 0 },
    },
    tiles: Array.isArray(raw.tiles) && raw.tiles.length > 0 ? raw.tiles.map((t) => ({ ...t })) : makeTiles(totalQuestions),
    finaleTileValues: raw.finaleTileValues ? { ...raw.finaleTileValues } : {},
    scoreBag: Array.isArray(raw.scoreBag) && raw.scoreBag.length > 0 ? [...raw.scoreBag] : [1, 2, 3, 4, 5, 6],
  };
}

export const GAME_TIMES = {
  wrong: 1200,
  correct: 3000,
  letter: 800,
  points: 3000,
  score: 900,
  finish: 4300,
} as const;

export const SAMPLE_QUESTIONS: Omit<QuizQuestion, "id">[] = [
  {
    category: "General Knowledge",
    text: "Which planet is known as the Red Planet?",
    choices: ["Venus", "Mars", "Jupiter", "Mercury"],
    correctChoiceIndex: 1,
    explanation:
      "Iron minerals in the Martian soil give Mars its reddish appearance.",
  },
  {
    category: "Maths",
    text: "What is 12 × 8?",
    choices: ["88", "94", "96", "108"],
    correctChoiceIndex: 2,
    explanation: "12 multiplied by 8 equals 96.",
  },
  {
    category: "Bible",
    text: "In which Gospel is the parable of the Good Samaritan found?",
    choices: ["Matthew", "Mark", "Luke", "John"],
    correctChoiceIndex: 2,
    explanation: "The parable is recorded in Luke 10.",
  },
];

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function blankQuestion(): QuizQuestion {
  return {
    id: uid("q"),
    category: "",
    text: "",
    choices: ["", "", "", ""],
    correctChoiceIndex: null,
    explanation: "",
  };
}

export function cloneQuestions(qs: QuizQuestion[]): QuizQuestion[] {
  return qs.map((q) => ({
    ...q,
    choices: [q.choices[0] ?? "", q.choices[1] ?? "", q.choices[2] ?? "", q.choices[3] ?? ""],
  }));
}

export function parseChoicesJson(raw: string | null | undefined): [string, string, string, string] {
  try {
    const parsed = JSON.parse(raw || "[]");
    if (Array.isArray(parsed)) {
      return [
        typeof parsed[0] === "string" ? parsed[0] : "",
        typeof parsed[1] === "string" ? parsed[1] : "",
        typeof parsed[2] === "string" ? parsed[2] : "",
        typeof parsed[3] === "string" ? parsed[3] : "",
      ];
    }
  } catch {
    /* fallback below */
  }
  return ["", "", "", ""];
}

// True or False questions use the usual four answer slots with C and D left empty.
export const TRUE_FALSE_CHOICES = ["True", "False", "", ""] as const;

export function isTrueFalse(choices: readonly string[]): boolean {
  return TRUE_FALSE_CHOICES.every((choice, i) => choices[i] === choice);
}

export function visibleChoices(choices: readonly string[]): string[] {
  return choices.slice(0, isTrueFalse(choices) ? 2 : 4);
}

export function questionProblems(q: Pick<QuizQuestion, "text" | "choices" | "correctChoiceIndex">): string[] {
  const issues: string[] = [];
  const answers = visibleChoices(q.choices);
  if (!q.text.trim()) issues.push("Add the question wording");
  answers.forEach((choice, i) => {
    if (!choice.trim()) issues.push(`Fill in answer ${String.fromCharCode(65 + i)}`);
  });
  const normalized = answers.map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (new Set(normalized).size !== normalized.length) {
    issues.push("Make each answer different");
  }
  if (
    q.correctChoiceIndex === null ||
    !Number.isInteger(q.correctChoiceIndex) ||
    q.correctChoiceIndex < 0 ||
    q.correctChoiceIndex >= answers.length
  ) {
    issues.push("Choose the correct answer");
  }
  return issues;
}

export function quizPlayabilityProblems(quiz: Pick<Quiz, "title" | "questions">): string[] {
  const issues: string[] = [];
  if (!quiz.title.trim()) issues.push("Add a quiz title.");
  if (quiz.questions.length < 2) {
    issues.push(`Add at least two questions (currently ${quiz.questions.length}).`);
  }

  quiz.questions.forEach((question, index) => {
    const problems = questionProblems(question).map((problem) =>
      problem === "Choose the correct answer"
        ? "Mark the correct answer by clicking its letter"
        : problem,
    );
    if (problems.length > 0) {
      issues.push(`Question ${index + 1}: ${problems.join("; ")}.`);
    }
  });

  return issues;
}

export function isQuizPlayable(quiz: Pick<Quiz, "title" | "questions">): boolean {
  return quizPlayabilityProblems(quiz).length === 0;
}

export function normalizeBankText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isLikelyDuplicate(
  bank: Pick<BankQuestion, "text" | "id">[],
  question: Pick<QuizQuestion, "text">,
  excludeId?: string,
): boolean {
  const wording = normalizeBankText(question?.text);
  return (
    Boolean(wording) &&
    bank.some((item) => item.id !== excludeId && normalizeBankText(item.text) === wording)
  );
}

/**
 * Generates Excel-style tile labels: A..Z, then AA, AB, ...
 * Prevents ASCII overflow ('[', '\\', etc.) when a quiz has > 25 questions.
 */
export function makeTileLabel(index: number): string {
  let n = index;
  let label = "";
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function makeTiles(questionCount: number): MysteryTile[] {
  return Array.from({ length: questionCount + 1 }, (_, i) => ({
    id: `t${i}`,
    label: makeTileLabel(i),
    used: false,
    revealedPoints: undefined,
  }));
}

export function shuffle<T>(input: readonly T[], rng: () => number = Math.random): T[] {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Balanced mystery-tile score picker (ported directly from QuizSpark v1.0.3).
 * Keeps score difference within ±4 on ordinary rounds, and forces a 2..5
 * lead on the penultimate question so the final round is always decisive.
 */
export function chooseBalancedOrdinaryScore(params: {
  activeScore: number;
  otherScore: number;
  questionIndex: number;
  totalQuestions: number;
  scoreBag: number[];
  rng?: () => number;
}): { score: number; nextBag: number[] } {
  const rng = params.rng ?? Math.random;
  const scoreDifference = params.activeScore - params.otherScore;
  const allScores = [1, 2, 3, 4, 5, 6];
  const isPenultimate = params.questionIndex === params.totalQuestions - 2;

  const allowedScores = allScores.filter((score) => {
    const newDifference = scoreDifference + score;
    if (isPenultimate) {
      return newDifference >= 2 && newDifference <= 5;
    }
    return Math.abs(newDifference) <= 4;
  });

  let bag = [...params.scoreBag];
  let chosenIndex = bag.findIndex((score) => allowedScores.includes(score));

  if (chosenIndex < 0) {
    bag = shuffle(allScores, rng);
    chosenIndex = bag.findIndex((score) => allowedScores.includes(score));
  }

  const fallback =
    allowedScores.length > 0
      ? allowedScores[Math.floor(rng() * allowedScores.length)]
      : 1;
  const score = chosenIndex >= 0 ? bag[chosenIndex] : fallback;
  const nextBag =
    chosenIndex >= 0
      ? [...bag.slice(0, chosenIndex), ...bag.slice(chosenIndex + 1)]
      : bag;

  return { score, nextBag };
}

/**
 * Decisive finale tile assignment: maps the 2 remaining unused tiles to one
 * losing value (< deficit) and one winning value (> deficit) for a 50/50 finish.
 */
export function computeFinaleTileValues(params: {
  leaderScore: number;
  trailingScore: number;
  availableTileIds: string[];
  rng?: () => number;
}): Record<string, number> {
  const rng = params.rng ?? Math.random;
  const deficit = params.leaderScore - params.trailingScore;
  const safeDeficit = Math.max(2, Math.min(5, deficit));
  const losingValues = [1, 2, 3, 4, 5, 6].filter((v) => v < safeDeficit);
  const winningValues = [1, 2, 3, 4, 5, 6].filter((v) => v > safeDeficit);
  const losingValue = losingValues[Math.floor(rng() * losingValues.length)];
  const winningValue = winningValues[Math.floor(rng() * winningValues.length)];
  const hiddenValues = shuffle([losingValue, winningValue], rng);

  const mapping: Record<string, number> = {};
  params.availableTileIds.slice(0, 2).forEach((tileId, index) => {
    mapping[tileId] = hiddenValues[index];
  });
  return mapping;
}

export function makeShareSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 7)
      : Math.random().toString(36).slice(2, 9);
  return base ? `${base}-${suffix}` : `quiz-${suffix}`;
}

export function formatEditedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/* ── Import / Export compatibility with QuizSpark desktop v1/v2 JSON ── */

export type NormalizedQuizInput = {
  title: string;
  description: string;
  questions: QuizQuestion[];
  starter: StarterTeam;
  scoringMode: ScoringMode;
  fixedPoints: number;
  wrongMode: WrongMode;
  editedAt: string;
};

export function validateImportedQuestion(raw: unknown, label: string): QuizQuestion {
  if (!raw || typeof raw !== "object") throw new Error(`${label} is invalid.`);
  const x = raw as Record<string, unknown>;
  const rawChoices = Array.isArray(x.choices) ? x.choices : [];
  if (rawChoices.length > 4 || rawChoices.some((a) => typeof a !== "string")) {
    throw new Error(`${label} has an invalid answer structure.`);
  }
  const choices: [string, string, string, string] = [
    (rawChoices[0] as string) || "",
    (rawChoices[1] as string) || "",
    (rawChoices[2] as string) || "",
    (rawChoices[3] as string) || "",
  ];
  const idx = x.correctChoiceIndex;
  const correctChoiceIndex =
    typeof idx === "number" && Number.isInteger(idx) && idx >= 0 && idx <= 3 ? idx : null;
  return {
    id: uid("q"),
    text: typeof x.text === "string" ? x.text : "",
    choices,
    correctChoiceIndex,
    category: typeof x.category === "string" ? x.category : "",
    explanation: typeof x.explanation === "string" ? x.explanation : "",
  };
}

export function normalizeImportedQuiz(raw: unknown, label = "Quiz"): NormalizedQuizInput {
  if (!raw || typeof raw !== "object") {
    throw new Error(`${label} has an invalid quiz structure.`);
  }
  const q = raw as Record<string, unknown>;
  if (!Array.isArray(q.questions)) {
    throw new Error(`${label} has an invalid quiz structure.`);
  }
  const questions = q.questions.map((x, i) =>
    validateImportedQuestion(x, `${label}, question ${i + 1}`),
  );
  while (questions.length < 2) questions.push(blankQuestion());

  const starter: StarterTeam =
    q.starter === "blue" || q.starter === "red" || q.starter === "random"
      ? q.starter
      : "random";
  const scoringMode: ScoringMode =
    q.scoringMode === "standard" || q.scoringMode === "mystery"
      ? q.scoringMode
      : "mystery";
  const fixedPoints =
    typeof q.fixedPoints === "number" && Number.isInteger(q.fixedPoints) && q.fixedPoints > 0
      ? q.fixedPoints
      : 1;
  const wrongMode: WrongMode =
    q.wrongMode === "one" || q.wrongMode === "keep" ? q.wrongMode : "keep";

  return {
    title: typeof q.title === "string" && q.title.trim() ? q.title.trim() : "Untitled Quiz",
    description: typeof q.description === "string" ? q.description : "",
    questions,
    starter,
    scoringMode,
    fixedPoints,
    wrongMode,
    editedAt: typeof q.editedAt === "string" ? q.editedAt : new Date().toISOString(),
  };
}

export function parseSingleQuizImport(data: unknown): NormalizedQuizInput {
  if (!data || typeof data !== "object") throw new Error("Unsupported Quiz Show file.");
  const d = data as Record<string, unknown>;
  if (d.format !== "quiz-show" || (d.version !== 1 && d.version !== 2)) {
    throw new Error("Unsupported Quiz Show file.");
  }
  return normalizeImportedQuiz(d.quiz);
}

export function parseLibraryBackupImport(data: unknown): NormalizedQuizInput[] {
  if (!data || typeof data !== "object") throw new Error("Unsupported library backup.");
  const d = data as Record<string, unknown>;
  if (d.format !== "quiz-show-library" || d.version !== 1 || !Array.isArray(d.quizzes)) {
    throw new Error("Unsupported library backup.");
  }
  return d.quizzes.map((q, i) => normalizeImportedQuiz(q, `Quiz ${i + 1}`));
}

export function buildSingleQuizExport(quiz: Quiz) {
  const incompleteCount = quiz.questions.filter((q) => questionProblems(q).length > 0).length;
  return {
    filename: `${(quiz.title || "quiz").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.quiz.json`,
    incompleteCount,
    payload: {
      format: "quiz-show" as const,
      version: 2 as const,
      status: incompleteCount ? ("draft" as const) : ("complete" as const),
      exportedAt: new Date().toISOString(),
      quiz: {
        title: quiz.title || "Untitled Quiz",
        description: quiz.description || "",
        questions: quiz.questions.map(({ text, choices, correctChoiceIndex, category, explanation }) => ({
          text: text || "",
          choices: [choices[0] || "", choices[1] || "", choices[2] || "", choices[3] || ""],
          correctChoiceIndex: Number.isInteger(correctChoiceIndex) ? correctChoiceIndex : null,
          category: category || "",
          explanation: explanation || "",
        })),
        starter: quiz.starter,
        scoringMode: quiz.scoringMode,
        fixedPoints: quiz.fixedPoints,
        wrongMode: quiz.wrongMode,
      },
    },
  };
}

export function buildLibraryBackupExport(quizzes: Quiz[]) {
  return {
    filename: `quiz-show-library-backup-${new Date().toISOString().slice(0, 10)}.json`,
    payload: {
      format: "quiz-show-library" as const,
      version: 1 as const,
      exportedAt: new Date().toISOString(),
      quizzes: quizzes.map((q) => ({
        id: q.id,
        title: q.title,
        description: q.description,
        questions: q.questions,
        starter: q.starter,
        scoringMode: q.scoringMode,
        fixedPoints: q.fixedPoints,
        wrongMode: q.wrongMode,
        editedAt: q.editedAt,
      })),
    },
  };
}

export function parseQuestionBankBackup(data: unknown): Omit<BankQuestion, "id">[] {
  if (!data || typeof data !== "object") {
    throw new Error("This is not a supported QuizSpark question-bank backup.");
  }
  const d = data as Record<string, unknown>;
  if (
    d.format !== "quiz-show-question-bank" ||
    d.version !== 1 ||
    !Array.isArray(d.questions)
  ) {
    throw new Error("This is not a supported QuizSpark question-bank backup.");
  }
  const seen = new Set<string>();
  return d.questions.map((raw, index) => {
    if (!raw || typeof raw !== "object") {
      throw new Error(`Banked question ${index + 1} is invalid.`);
    }
    const item = raw as Record<string, unknown>;
    if (typeof item.text !== "string" || !item.text.trim()) {
      throw new Error(`Banked question ${index + 1} has no wording.`);
    }
    if (
      !Array.isArray(item.choices) ||
      item.choices.length !== 4 ||
      item.choices.some((c) => typeof c !== "string") ||
      visibleChoices(item.choices as string[]).some((c) => !c.trim())
    ) {
      throw new Error(`Banked question ${index + 1} must contain four completed answers.`);
    }
    const answerCount = visibleChoices(item.choices as string[]).length;
    const idx = item.correctChoiceIndex;
    if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx >= answerCount) {
      throw new Error(`Banked question ${index + 1} has an invalid correct answer.`);
    }
    const trimmedChoices = item.choices.map((c) => (c as string).trim()) as [
      string,
      string,
      string,
      string,
    ];
    if (new Set(visibleChoices(trimmedChoices).map((c) => c.toLowerCase())).size !== answerCount) {
      throw new Error(`Banked question ${index + 1} contains duplicate answers.`);
    }
    const wording = normalizeBankText(item.text);
    if (seen.has(wording)) {
      throw new Error(`The backup contains duplicate wording at question ${index + 1}.`);
    }
    seen.add(wording);
    return {
      text: item.text.trim(),
      choices: trimmedChoices,
      correctChoiceIndex: idx,
      category: typeof item.category === "string" ? item.category.trim() : "",
      explanation: typeof item.explanation === "string" ? item.explanation.trim() : "",
      savedAt: typeof item.savedAt === "string" ? item.savedAt : new Date().toISOString(),
    };
  });
}

export function buildQuestionBankBackupExport(bank: BankQuestion[]) {
  return {
    filename: `quiz-show-question-bank-backup-${new Date().toISOString().slice(0, 10)}.json`,
    payload: {
      format: "quiz-show-question-bank" as const,
      version: 1 as const,
      exportedAt: new Date().toISOString(),
      questions: bank,
    },
  };
}
