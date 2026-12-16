import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { getDb, schema } from "./db.server";
import {
  SAMPLE_QUESTIONS,
  blankQuestion,
  isQuizPlayable,
  makeShareSlug,
  parseChoicesJson,
  uid,
  type NormalizedQuizInput,
  type Quiz,
  type QuizQuestion,
  type QuizVisibility,
  type ScoringMode,
  type SharedQuizSummary,
  type StarterTeam,
  type UserSettingsData,
  type WrongMode,
} from "./quiz";

type Db = ReturnType<typeof getDb>;

function mapQuestionRow(row: typeof schema.quizQuestion.$inferSelect): QuizQuestion {
  return {
    id: row.id,
    category: row.category,
    text: row.text,
    choices: parseChoicesJson(row.choicesJson),
    correctChoiceIndex: row.correctChoiceIndex,
    explanation: row.explanation,
  };
}

function mapQuizRow(
  row: typeof schema.quiz.$inferSelect,
  questions: QuizQuestion[],
  ownerName?: string,
): Quiz {
  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName,
    title: row.title,
    description: row.description,
    questions,
    starter: (row.starter as StarterTeam) || "random",
    scoringMode: (row.scoringMode as ScoringMode) || "mystery",
    fixedPoints: row.fixedPoints || 1,
    wrongMode: (row.wrongMode as WrongMode) || "keep",
    visibility: (row.visibility as QuizVisibility) || "private",
    shareSlug: row.shareSlug ?? null,
    playCount: row.playCount,
    cloneCount: row.cloneCount,
    publishedAt: row.publishedAt ?? null,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
  };
}

async function attachQuestions(
  db: Db,
  quizRows: (typeof schema.quiz.$inferSelect)[],
  ownerNames?: Map<string, string>,
): Promise<Quiz[]> {
  if (quizRows.length === 0) return [];
  const ids = quizRows.map((q) => q.id);
  const questionRows = await db
    .select()
    .from(schema.quizQuestion)
    .where(inArray(schema.quizQuestion.quizId, ids))
    .orderBy(asc(schema.quizQuestion.position));

  const byQuiz = new Map<string, QuizQuestion[]>();
  for (const row of questionRows) {
    const list = byQuiz.get(row.quizId) ?? [];
    list.push(mapQuestionRow(row));
    byQuiz.set(row.quizId, list);
  }

  return quizRows.map((row) =>
    mapQuizRow(row, byQuiz.get(row.id) ?? [], ownerNames?.get(row.ownerId)),
  );
}

/** List all quizzes owned by a user, newest edited first. */
export async function listUserQuizzes(d1: D1Database, userId: string): Promise<Quiz[]> {
  const db = getDb(d1);
  const rows = await db
    .select()
    .from(schema.quiz)
    .where(eq(schema.quiz.ownerId, userId))
    .orderBy(desc(schema.quiz.editedAt));
  return attachQuestions(db, rows);
}

/** Fetch a single quiz by ID (with owner display name). */
export async function getQuizById(d1: D1Database, quizId: string): Promise<Quiz | null> {
  const db = getDb(d1);
  const rows = await db
    .select({
      quiz: schema.quiz,
      ownerName: schema.user.name,
    })
    .from(schema.quiz)
    .leftJoin(schema.user, eq(schema.quiz.ownerId, schema.user.id))
    .where(eq(schema.quiz.id, quizId))
    .limit(1);
  if (rows.length === 0) return null;
  const ownerNames = new Map<string, string>();
  if (rows[0].ownerName) ownerNames.set(rows[0].quiz.ownerId, rows[0].ownerName);
  const [mapped] = await attachQuestions(db, [rows[0].quiz], ownerNames);
  return mapped ?? null;
}

/** Fetch a public or unlisted shared quiz by its shareSlug. */
export async function getSharedQuizBySlug(
  d1: D1Database,
  shareSlug: string,
): Promise<Quiz | null> {
  const db = getDb(d1);
  const rows = await db
    .select({
      quiz: schema.quiz,
      ownerName: schema.user.name,
    })
    .from(schema.quiz)
    .leftJoin(schema.user, eq(schema.quiz.ownerId, schema.user.id))
    .where(eq(schema.quiz.shareSlug, shareSlug))
    .limit(1);
  if (rows.length === 0) return null;
  if (rows[0].quiz.visibility === "private") return null;
  const ownerNames = new Map<string, string>();
  if (rows[0].ownerName) ownerNames.set(rows[0].quiz.ownerId, rows[0].ownerName);
  const [mapped] = await attachQuestions(db, [rows[0].quiz], ownerNames);
  return mapped ?? null;
}

/** List all publicly shared playable quizzes for the /explore catalog. */
export async function listPublicQuizzes(d1: D1Database): Promise<SharedQuizSummary[]> {
  const db = getDb(d1);
  const rows = await db
    .select({
      quiz: schema.quiz,
      ownerName: schema.user.name,
    })
    .from(schema.quiz)
    .leftJoin(schema.user, eq(schema.quiz.ownerId, schema.user.id))
    .where(eq(schema.quiz.visibility, "public"))
    .orderBy(desc(schema.quiz.publishedAt), desc(schema.quiz.editedAt));

  if (rows.length === 0) return [];
  const ownerNames = new Map<string, string>();
  for (const r of rows) {
    if (r.ownerName) ownerNames.set(r.quiz.ownerId, r.ownerName);
  }
  const hydrated = await attachQuestions(
    db,
    rows.map((r) => r.quiz),
    ownerNames,
  );

  return hydrated
    .filter((q) => q.shareSlug && isQuizPlayable(q))
    .map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description,
      authorName: q.ownerName || "QuizSpark Host",
      ownerId: q.ownerId,
      shareSlug: q.shareSlug!,
      questionCount: q.questions.length,
      categories: Array.from(new Set(q.questions.map((x) => x.category.trim()).filter(Boolean))),
      scoringMode: q.scoringMode,
      playCount: q.playCount,
      cloneCount: q.cloneCount,
      publishedAt: q.publishedAt,
      editedAt: q.editedAt,
    }));
}

async function replaceQuestions(db: Db, quizId: string, questions: QuizQuestion[]) {
  await db.delete(schema.quizQuestion).where(eq(schema.quizQuestion.quizId, quizId));
  if (questions.length === 0) return;

  const rows = questions.map((q, position) => ({
    id: q.id || uid("q"),
    quizId,
    position,
    category: q.category || "",
    text: q.text || "",
    choicesJson: JSON.stringify([
      q.choices[0] || "",
      q.choices[1] || "",
      q.choices[2] || "",
      q.choices[3] || "",
    ]),
    correctChoiceIndex:
      typeof q.correctChoiceIndex === "number" &&
      Number.isInteger(q.correctChoiceIndex) &&
      q.correctChoiceIndex >= 0 &&
      q.correctChoiceIndex <= 3
        ? q.correctChoiceIndex
        : null,
    explanation: q.explanation || "",
  }));

  // D1 parameter limits: insert in chunks of 10 questions (70 params/chunk)
  for (let i = 0; i < rows.length; i += 10) {
    await db.insert(schema.quizQuestion).values(rows.slice(i, i + 10));
  }
}

/** Create a brand-new quiz (blank draft or from NormalizedQuizInput). */
export async function createQuiz(
  d1: D1Database,
  ownerId: string,
  input?: Partial<NormalizedQuizInput> & { clonedFromId?: string },
): Promise<Quiz> {
  const db = getDb(d1);
  const now = new Date().toISOString();
  const id = uid("quiz");
  const questions = (
    input?.questions ?? [blankQuestion(), blankQuestion()]
  ).map((q) => ({ ...q, id: uid("q") }));

  await db.insert(schema.quiz).values({
    id,
    ownerId,
    title: input?.title ?? "Untitled Quiz",
    description: input?.description ?? "",
    starter: input?.starter ?? "random",
    scoringMode: input?.scoringMode ?? "mystery",
    fixedPoints: input?.fixedPoints ?? 1,
    wrongMode: input?.wrongMode ?? "keep",
    visibility: "private",
    shareSlug: null,
    clonedFromId: input?.clonedFromId ?? null,
    playCount: 0,
    cloneCount: 0,
    publishedAt: null,
    createdAt: now,
    editedAt: input?.editedAt ?? now,
  });

  await replaceQuestions(db, id, questions);
  return (await getQuizById(d1, id))!;
}

/** Seed the classic 3-question "Assembly Quiz" for a brand-new user. */
export async function seedSampleQuizForUser(d1: D1Database, ownerId: string): Promise<Quiz> {
  return createQuiz(d1, ownerId, {
    title: "Assembly Quiz",
    description: "A lively two-team quiz for an assembly or all-age church gathering.",
    questions: SAMPLE_QUESTIONS.map((q) => ({ ...q, id: uid("q") })),
    starter: "random",
    scoringMode: "mystery",
    fixedPoints: 1,
    wrongMode: "keep",
  });
}

/** Save updated details, questions, and gameplay settings for an owned quiz. */
export async function updateQuiz(
  d1: D1Database,
  ownerId: string,
  quizId: string,
  patch: {
    title?: string;
    description?: string;
    starter?: StarterTeam;
    scoringMode?: ScoringMode;
    fixedPoints?: number;
    wrongMode?: WrongMode;
    questions?: QuizQuestion[];
  },
): Promise<Quiz | null> {
  const db = getDb(d1);
  const [existing] = await db
    .select()
    .from(schema.quiz)
    .where(and(eq(schema.quiz.id, quizId), eq(schema.quiz.ownerId, ownerId)))
    .limit(1);
  if (!existing) return null;

  const now = new Date().toISOString();
  await db
    .update(schema.quiz)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.starter !== undefined ? { starter: patch.starter } : {}),
      ...(patch.scoringMode !== undefined ? { scoringMode: patch.scoringMode } : {}),
      ...(patch.fixedPoints !== undefined ? { fixedPoints: patch.fixedPoints } : {}),
      ...(patch.wrongMode !== undefined ? { wrongMode: patch.wrongMode } : {}),
      editedAt: now,
    })
    .where(eq(schema.quiz.id, quizId));

  if (patch.questions !== undefined) {
    // Ensure unique question IDs across the whole table
    const normalized = patch.questions.map((q) => ({
      ...q,
      id: q.id || uid("q"),
    }));
    await replaceQuestions(db, quizId, normalized);
  }

  return getQuizById(d1, quizId);
}

/** Update visibility ('private' | 'unlisted' | 'public') and ensure shareSlug exists when shared. */
export async function updateQuizSharing(
  d1: D1Database,
  ownerId: string,
  quizId: string,
  visibility: QuizVisibility,
  isAdmin = false,
): Promise<{ ok: true; quiz: Quiz } | { ok: false; error: string }> {
  const db = getDb(d1);
  const existing = await getQuizById(d1, quizId);
  if (!existing) return { ok: false, error: "Quiz not found." };
  if (existing.ownerId !== ownerId && !isAdmin) {
    return { ok: false, error: "You do not have permission to share this quiz." };
  }
  if (visibility !== "private" && !isQuizPlayable(existing)) {
    return {
      ok: false,
      error: "Complete all questions (at least 2) and add a title before sharing this quiz.",
    };
  }

  const now = new Date().toISOString();
  const shareSlug =
    visibility === "private"
      ? existing.shareSlug
      : existing.shareSlug || makeShareSlug(existing.title);
  const publishedAt =
    visibility === "public" ? existing.publishedAt || now : existing.publishedAt;

  await db
    .update(schema.quiz)
    .set({
      visibility,
      shareSlug,
      publishedAt,
      editedAt: now,
    })
    .where(eq(schema.quiz.id, quizId));

  const updated = await getQuizById(d1, quizId);
  return { ok: true, quiz: updated! };
}

export async function deleteQuiz(
  d1: D1Database,
  ownerId: string,
  quizId: string,
): Promise<boolean> {
  const db = getDb(d1);
  const [existing] = await db
    .select({ id: schema.quiz.id })
    .from(schema.quiz)
    .where(and(eq(schema.quiz.id, quizId), eq(schema.quiz.ownerId, ownerId)))
    .limit(1);
  if (!existing) return false;
  await db.delete(schema.quiz).where(eq(schema.quiz.id, quizId));
  return true;
}

/** Clone an owned or shared quiz into `targetOwnerId`'s library. */
export async function cloneQuizForUser(
  d1: D1Database,
  targetOwnerId: string,
  sourceQuizId: string,
): Promise<Quiz | null> {
  const source = await getQuizById(d1, sourceQuizId);
  if (!source) return null;
  if (source.ownerId !== targetOwnerId && source.visibility === "private") {
    return null;
  }

  const isOwnDuplicate = source.ownerId === targetOwnerId;
  const title = isOwnDuplicate
    ? `${source.title || "Untitled Quiz"} (copy)`
    : source.title || "Untitled Quiz";

  const cloned = await createQuiz(d1, targetOwnerId, {
    title,
    description: source.description,
    questions: source.questions,
    starter: source.starter,
    scoringMode: source.scoringMode,
    fixedPoints: source.fixedPoints,
    wrongMode: source.wrongMode,
    clonedFromId: isOwnDuplicate ? undefined : source.id,
  });

  if (!isOwnDuplicate) {
    const db = getDb(d1);
    await db
      .update(schema.quiz)
      .set({ cloneCount: sql`${schema.quiz.cloneCount} + 1` })
      .where(eq(schema.quiz.id, source.id));
  }

  return cloned;
}

export async function incrementPlayCount(d1: D1Database, quizId: string): Promise<void> {
  const db = getDb(d1);
  await db
    .update(schema.quiz)
    .set({ playCount: sql`${schema.quiz.playCount} + 1` })
    .where(eq(schema.quiz.id, quizId));
}

/** Replace the user's entire quiz library with a restored backup. */
export async function replaceUserLibrary(
  d1: D1Database,
  ownerId: string,
  quizzes: NormalizedQuizInput[],
): Promise<Quiz[]> {
  const db = getDb(d1);
  await db.delete(schema.quiz).where(eq(schema.quiz.ownerId, ownerId));
  for (const q of quizzes) {
    await createQuiz(d1, ownerId, q);
  }
  return listUserQuizzes(d1, ownerId);
}

/* ── User audio/display settings ── */

export async function getUserSettings(
  d1: D1Database,
  userId: string,
): Promise<UserSettingsData> {
  const db = getDb(d1);
  const [row] = await db
    .select()
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  if (!row) {
    return { soundEnabled: true, soundVolume: 0.65, showWelcome: true };
  }
  return {
    soundEnabled: row.soundEnabled,
    soundVolume: Math.min(1, Math.max(0, row.soundVolume / 100)),
    showWelcome: row.showWelcome,
  };
}

export async function saveUserSettings(
  d1: D1Database,
  userId: string,
  patch: Partial<UserSettingsData>,
): Promise<UserSettingsData> {
  const current = await getUserSettings(d1, userId);
  const next: UserSettingsData = {
    soundEnabled: patch.soundEnabled ?? current.soundEnabled,
    soundVolume:
      patch.soundVolume !== undefined
        ? Math.min(1, Math.max(0, patch.soundVolume))
        : current.soundVolume,
    showWelcome: patch.showWelcome ?? current.showWelcome,
  };
  const db = getDb(d1);
  const now = new Date().toISOString();
  await db
    .insert(schema.userSettings)
    .values({
      userId,
      soundEnabled: next.soundEnabled,
      soundVolume: Math.round(next.soundVolume * 100),
      showWelcome: next.showWelcome,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.userSettings.userId,
      set: {
        soundEnabled: next.soundEnabled,
        soundVolume: Math.round(next.soundVolume * 100),
        showWelcome: next.showWelcome,
        updatedAt: now,
      },
    });
  return next;
}
