/**
 * Pure Audience Party Mode domain types, safe auto-name generator,
 * short room-code generator, speed-weighted scoring, and leaderboard ranking.
 * Safe to run in Cloudflare Workers, Durable Objects, browser, and Vitest.
 */

export type PlayMode = "classic" | "party";
export type PartyScoringStyle = "flat" | "speed";
export type PartyNameMode = "auto" | "custom";
export type PartyPhase = "lobby" | "voting" | "revealed" | "leaderboard" | "results";

export type PartyConfig = {
  scoringStyle: PartyScoringStyle;
  nameMode: PartyNameMode;
  /** Seconds over which the 0..10 speed bonus decays when scoringStyle === "speed". */
  speedWindowSeconds: number;
  /** Seconds players have to answer, or null to leave voting open until the host closes it. */
  questionTimerSeconds: number | null;
};

export const PARTY_QUESTION_TIMER_PRESETS = [10, 15, 20, 30, 45, 60] as const;
export const PARTY_SPEED_WINDOW_PRESETS = [5, 10, 15, 20, 25] as const;

export const DEFAULT_PARTY_CONFIG: PartyConfig = {
  scoringStyle: "speed",
  nameMode: "auto",
  speedWindowSeconds: 20,
  questionTimerSeconds: null,
};

export type PartyPlayerSummary = {
  id: string;
  name: string;
  score: number;
  streak: number;
  correctCount: number;
  connected: boolean;
  joinedAt: number;
};

export type PartyRoundResult = {
  points: number;
  correct: boolean;
};

export type PartyRoundHistory = Record<string, Record<string, PartyRoundResult>>;

export type PartyRedoSnapshot = {
  phase: PartyPhase;
  questionIndex: number;
  questionOpenedAt: number | null;
  questionElapsedMs: number | null;
  paused: boolean;
  roundHistoryFromIndex: number;
  roundHistory: PartyRoundHistory;
  currentVotes: Record<string, { choiceIndex: number; elapsedMs: number }>;
  lastRoundResults: Record<string, PartyRoundResult>;
  playerStats: Record<
    string,
    Pick<PartyPlayerSummary, "score" | "streak" | "correctCount">
  >;
};

type PartyTimelineState = {
  phase: PartyPhase;
  questionIndex: number;
  questionOpenedAt: number | null;
  paused: boolean;
  pausedAt: number | null;
  currentVotes: Record<string, { choiceIndex: number; answeredAt: number }>;
  lastRoundResults: Record<string, PartyRoundResult>;
  roundHistory: PartyRoundHistory;
  players: readonly Pick<
    PartyPlayerSummary,
    "id" | "score" | "streak" | "correctCount"
  >[];
};

export function capturePartyRedoSnapshot(
  state: PartyTimelineState,
  roundHistoryFromIndex: number,
  now = Date.now(),
): PartyRedoSnapshot {
  const openedAt = state.questionOpenedAt;
  const referenceTime = state.paused ? (state.pausedAt ?? now) : now;
  const questionElapsedMs =
    state.phase === "voting" && openedAt !== null
      ? Math.max(0, referenceTime - openedAt)
      : null;

  return {
    phase: state.phase,
    questionIndex: state.questionIndex,
    questionOpenedAt: openedAt,
    questionElapsedMs,
    paused: state.phase === "voting" && state.paused,
    roundHistoryFromIndex,
    roundHistory: Object.fromEntries(
      Object.entries(state.roundHistory)
        .filter(([index]) => Number(index) >= roundHistoryFromIndex)
        .map(([index, results]) => [index, { ...results }]),
    ),
    currentVotes: Object.fromEntries(
      Object.entries(state.currentVotes).map(([playerId, vote]) => [
        playerId,
        {
          choiceIndex: vote.choiceIndex,
          elapsedMs: openedAt === null ? 0 : Math.max(0, vote.answeredAt - openedAt),
        },
      ]),
    ),
    lastRoundResults: { ...state.lastRoundResults },
    playerStats: Object.fromEntries(
      state.players.map((player) => [
        player.id,
        {
          score: player.score,
          streak: player.streak,
          correctCount: player.correctCount,
        },
      ]),
    ),
  };
}

export function restorePartyRedoSnapshot(
  snapshot: PartyRedoSnapshot,
  currentPlayers: readonly Pick<PartyPlayerSummary, "id">[],
  currentRoundHistory: PartyRoundHistory,
  now = Date.now(),
) {
  const playerIds = new Set(currentPlayers.map((player) => player.id));
  const roundHistory: PartyRoundHistory = Object.fromEntries(
    Object.entries(currentRoundHistory)
      .filter(([index]) => Number(index) < snapshot.roundHistoryFromIndex)
      .map(([index, results]) => [
        index,
        Object.fromEntries(Object.entries(results).filter(([id]) => playerIds.has(id))),
      ]),
  );
  for (const [index, results] of Object.entries(snapshot.roundHistory)) {
    roundHistory[index] = Object.fromEntries(
      Object.entries(results).filter(([id]) => playerIds.has(id)),
    );
  }

  const questionOpenedAt =
    snapshot.phase === "voting" && snapshot.questionElapsedMs !== null
      ? now - snapshot.questionElapsedMs
      : snapshot.questionOpenedAt;

  return {
    phase: snapshot.phase,
    questionIndex: snapshot.questionIndex,
    questionOpenedAt,
    paused: snapshot.paused,
    pausedAt: snapshot.paused ? now : null,
    roundHistory,
    currentVotes: Object.fromEntries(
      Object.entries(snapshot.currentVotes)
        .filter(([playerId]) => playerIds.has(playerId))
        .map(([playerId, vote]) => [
          playerId,
          {
            choiceIndex: vote.choiceIndex,
            answeredAt:
              questionOpenedAt === null ? now : questionOpenedAt + vote.elapsedMs,
          },
        ]),
    ),
    lastRoundResults: Object.fromEntries(
      Object.entries(snapshot.lastRoundResults).filter(([playerId]) => playerIds.has(playerId)),
    ),
    playerStats: Object.fromEntries(
      Object.entries(snapshot.playerStats).filter(([playerId]) => playerIds.has(playerId)),
    ),
  };
}

export type PartyLeaderboardEntry = {
  playerId: string;
  name: string;
  score: number;
  streak: number;
  correctCount: number;
  rank: number;
  lastRoundPoints: number;
  connected: boolean;
};

export type PartyQuestionSummary = {
  index: number;
  category: string;
  text: string;
  choices: [string, string, string, string];
  /** Present for host roles always, and for players ONLY after voting closes. */
  correctChoiceIndex?: number | null;
  explanation?: string;
};

export type PartyPersonalState = {
  playerId: string;
  name: string;
  score: number;
  streak: number;
  correctCount: number;
  rank: number | null;
  totalPlayers: number;
  votedChoiceIndex: number | null;
  lastRoundPoints: number | null;
  lastRoundCorrect: boolean | null;
};

export type PartyRoomState = {
  sessionId: string;
  quizId: string;
  quizTitle: string;
  joinCode: string;
  totalQuestions: number;
  config: PartyConfig;
  phase: PartyPhase;
  questionIndex: number;
  questionOpenedAt: number | null;
  paused: boolean;
  pausedAt: number | null;
  canGoBack: boolean;
  canRedo: boolean;
  roomLocked: boolean;
  playerCount: number;
  connectedPlayerCount: number;
  answeredCount: number;
  /** 4-element array of vote counts [A, B, C, D]; populated once revealed (or live for host). */
  voteCounts: [number, number, number, number];
  currentQuestion: PartyQuestionSummary | null;
  /** Full player roster (sent to host roles; trimmed/top leaderboard sent to players). */
  players: PartyPlayerSummary[];
  leaderboard: PartyLeaderboardEntry[];
  /** Personalized state for the receiving player socket (null for host/stage/controller). */
  me: PartyPersonalState | null;
  updatedAt: string;
};

const JOIN_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Small blocklist of awkward 4-letter substrings so random codes stay family-friendly. */
const BLOCKED_CODE_PARTS = [
  "FUCK",
  "SHIT",
  "CUNT",
  "DICK",
  "COCK",
  "PISS",
  "ARSE",
  "TWAT",
  "SLUT",
  "WHOR",
  "CRAP",
  "DAMN",
  "HELL",
  "NAZI",
  "PORN",
  "SEXY",
  "TIT",
  "ASS",
  "FAG",
  "NIG",
  "KKK",
  "CUM",
  "SUCK",
  "POOP",
];

export function normalizeJoinCode(raw: string): string {
  return String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

export function generateJoinCode(rng: () => number = Math.random): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      const idx = Math.floor(rng() * JOIN_CODE_ALPHABET.length);
      code += JOIN_CODE_ALPHABET[idx];
    }
    if (!BLOCKED_CODE_PARTS.some((bad) => code.includes(bad))) {
      return code;
    }
  }
  return "QZ24";
}

const NAME_ADJECTIVES = [
  "Cosmic",
  "Sparky",
  "Turbo",
  "Neon",
  "Golden",
  "Bouncy",
  "Clever",
  "Mighty",
  "Zippy",
  "Sunny",
  "Swift",
  "Stellar",
  "Lucky",
  "Dazzling",
  "Jolly",
  "Brave",
  "Pixel",
  "Electric",
  "Breezy",
  "Radiant",
  "Snappy",
  "Witty",
  "Zesty",
  "Nimble",
  "Vibrant",
  "Groovy",
  "Epic",
  "Bright",
  "Cheerful",
  "Crisp",
  "Fizzy",
  "Friendly",
  "Glowing",
  "Happy",
  "Lively",
  "Magic",
  "Mega",
  "Peppy",
  "Plucky",
  "Quirky",
  "Rocket",
  "Shiny",
  "Sonic",
  "Super",
  "Vivid",
  "Wonder",
  "Blazing",
  "Crystal",
  "Velvet",
  "Silver",
  "Emerald",
  "Coral",
] as const;

const NAME_NOUNS = [
  "Otter",
  "Badger",
  "Falcon",
  "Fox",
  "Penguin",
  "Hedgehog",
  "Dolphin",
  "Panda",
  "Koala",
  "Lynx",
  "Robin",
  "Comet",
  "Spark",
  "Phoenix",
  "Dragon",
  "Tiger",
  "Owl",
  "Rabbit",
  "Squirrel",
  "Turtle",
  "Whale",
  "Puffin",
  "Cheetah",
  "Meerkat",
  "Alpaca",
  "Narwhal",
  "Quokka",
  "Wombat",
  "Toucan",
  "Flamingo",
  "Gecko",
  "Kestrel",
  "Sparrow",
  "Finch",
  "Bison",
  "Moose",
  "Orca",
  "Seal",
  "Corgi",
  "Beagle",
  "Husky",
  "Marmot",
  "Lemur",
  "Ocelot",
  "Puma",
  "Macaw",
  "Heron",
  "Wren",
  "Meteor",
  "Nova",
  "Prism",
  "Bolt",
] as const;

const ADJECTIVE_SET = new Set<string>(NAME_ADJECTIVES);
const NOUN_SET = new Set<string>(NAME_NOUNS);

/**
 * Checks whether a candidate name matches our curated family-friendly
 * auto-generated format ("Adjective Noun" or "Adjective Noun NN").
 */
export function isValidAutoGeneratedName(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 2) {
    return ADJECTIVE_SET.has(parts[0]) && NOUN_SET.has(parts[1]);
  }
  if (parts.length === 3) {
    return (
      ADJECTIVE_SET.has(parts[0]) &&
      NOUN_SET.has(parts[1]) &&
      /^\d{2}$/.test(parts[2])
    );
  }
  return false;
}

/**
 * Generates a family-friendly two-word player nickname (e.g. "Cosmic Otter").
 * Optionally avoids collisions with names already taken in the room.
 */
export function generatePlayerName(
  takenNames?: Iterable<string>,
  rng: () => number = Math.random,
): string {
  const taken = new Set<string>();
  if (takenNames) {
    for (const n of takenNames) taken.add(n.trim().toLowerCase());
  }

  for (let attempt = 0; attempt < 40; attempt++) {
    const adj = NAME_ADJECTIVES[Math.floor(rng() * NAME_ADJECTIVES.length)];
    const noun = NAME_NOUNS[Math.floor(rng() * NAME_NOUNS.length)];
    const candidate = `${adj} ${noun}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }

  const adj = NAME_ADJECTIVES[Math.floor(rng() * NAME_ADJECTIVES.length)];
  const noun = NAME_NOUNS[Math.floor(rng() * NAME_NOUNS.length)];
  const num = Math.floor(rng() * 89) + 10;
  return `${adj} ${noun} ${num}`;
}

/**
 * Cleans a custom player nickname: collapses whitespace, strips control chars,
 * caps length at 24 characters, and falls back to an auto-generated name if empty.
 */
export function sanitizePlayerName(raw: unknown, fallback?: string): string {
  const cleaned = String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  if (cleaned.length >= 1) return cleaned;
  return fallback || generatePlayerName();
}

export function normalizePartyConfig(raw: unknown): PartyConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PARTY_CONFIG };
  const x = raw as Record<string, unknown>;
  const scoringStyle: PartyScoringStyle = x.scoringStyle === "flat" ? "flat" : "speed";
  const nameMode: PartyNameMode = x.nameMode === "custom" ? "custom" : "auto";
  const rawWindow = Number(x.speedWindowSeconds);
  const speedWindowSeconds = PARTY_SPEED_WINDOW_PRESETS.find(
    (seconds) => seconds === rawWindow,
  ) ?? DEFAULT_PARTY_CONFIG.speedWindowSeconds;
  const questionTimerSeconds =
    PARTY_QUESTION_TIMER_PRESETS.find(
      (seconds) => seconds === Number(x.questionTimerSeconds),
    ) ?? null;
  return { scoringStyle, nameMode, speedWindowSeconds, questionTimerSeconds };
}

export function getPartyTimeRemainingSeconds(
  durationSeconds: number | null,
  questionOpenedAt: number | null,
  now: number,
): number | null {
  if (durationSeconds === null || questionOpenedAt === null) return null;
  return Math.max(0, Math.ceil((questionOpenedAt + durationSeconds * 1000 - now) / 1000));
}

/**
 * Calculates points awarded for a single question answer in Audience Party mode:
 * - Wrong answer: 0 points
 * - Flat scoring: 10 points per correct answer
 * - Speed-weighted scoring: 10 base points + up to 10 bonus points decaying linearly
 *   across the configured speed window (with a 5-second minimum).
 */
export function calculatePartyPoints(params: {
  correct: boolean;
  scoringStyle: PartyScoringStyle;
  elapsedMs: number;
  speedWindowSeconds: number;
}): number {
  if (!params.correct) return 0;
  if (params.scoringStyle === "flat") return 10;

  const windowMs = Math.max(5000, params.speedWindowSeconds * 1000);
  const clampedElapsed = Math.max(0, params.elapsedMs);
  const ratio = Math.max(0, Math.min(1, 1 - clampedElapsed / windowMs));
  return 10 + Math.round(10 * ratio);
}

export function recalculatePartyPlayerStats<
  T extends Pick<PartyPlayerSummary, "id" | "score" | "streak" | "correctCount">,
>(
  players: readonly T[],
  history: PartyRoundHistory,
  completedQuestionCount: number,
): T[] {
  return players.map((player) => {
    let score = 0;
    let correctCount = 0;
    let streak = 0;

    for (let questionIndex = 0; questionIndex < completedQuestionCount; questionIndex++) {
      const result = history[String(questionIndex)]?.[player.id];
      if (!result) {
        streak = 0;
        continue;
      }

      score += result.points;
      if (result.correct) {
        correctCount++;
        streak++;
      } else {
        streak = 0;
      }
    }

    return { ...player, score, correctCount, streak };
  });
}

/**
 * Produces standard competition-ranked leaderboard entries (ties share the same rank: 1, 1, 3...).
 * Sorted by score desc, then correctCount desc, then joinedAt asc.
 */
export function rankPartyPlayers(
  players: readonly PartyPlayerSummary[],
  lastRoundPointsMap?: ReadonlyMap<string, number>,
): PartyLeaderboardEntry[] {
  const sorted = [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.joinedAt - b.joinedAt;
  });

  const result: PartyLeaderboardEntry[] = [];
  let prevScore: number | null = null;
  let currentRank = 0;

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (prevScore === null || p.score < prevScore) {
      currentRank = i + 1;
      prevScore = p.score;
    }
    result.push({
      playerId: p.id,
      name: p.name,
      score: p.score,
      streak: p.streak,
      correctCount: p.correctCount,
      rank: currentRank,
      lastRoundPoints: lastRoundPointsMap?.get(p.id) ?? 0,
      connected: p.connected,
    });
  }
  return result;
}
