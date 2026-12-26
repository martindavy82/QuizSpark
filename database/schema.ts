import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * QuizSpark database schema (Drizzle + Cloudflare D1).
 * THIS FILE IS THE SOURCE OF TRUTH. Change it, then:
 *   npm run db:generate && npm run db:migrate:local && npm run db:migrate:remote
 * Never hand-edit a generated migration — regenerate.
 */

/* ── Auth (Better Auth core + QuizSpark role) ── */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  // 'user' | 'admin'. Open self-signup for all verified/Google users.
  // First admin on a fresh DB is bootstrapped via one-off SQL (see README).
  role: text("role").notNull().default("user"),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

/* ── QuizSpark domain model ── */

export const quiz = sqliteTable(
  "quiz",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled Quiz"),
    description: text("description").notNull().default(""),
    // 'blue' | 'red' | 'random'
    starter: text("starter").notNull().default("random"),
    // 'standard' | 'mystery'
    scoringMode: text("scoring_mode").notNull().default("mystery"),
    fixedPoints: integer("fixed_points").notNull().default(1),
    // 'one' | 'keep'
    wrongMode: text("wrong_mode").notNull().default("keep"),
    // 'private' | 'unlisted' | 'public'
    visibility: text("visibility").notNull().default("private"),
    // Public/unlisted share link slug (/share/:shareSlug)
    shareSlug: text("share_slug").unique(),
    clonedFromId: text("cloned_from_id"),
    playCount: integer("play_count").notNull().default(0),
    cloneCount: integer("clone_count").notNull().default(0),
    publishedAt: text("published_at"),
    createdAt: text("created_at").notNull(),
    editedAt: text("edited_at").notNull(),
  },
  (table) => [
    index("quiz_owner_idx").on(table.ownerId),
    index("quiz_visibility_edited_idx").on(table.visibility, table.editedAt),
  ],
);

export const quizQuestion = sqliteTable(
  "quiz_question",
  {
    id: text("id").primaryKey(),
    quizId: text("quiz_id")
      .notNull()
      .references(() => quiz.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    category: text("category").notNull().default(""),
    text: text("text").notNull().default(""),
    // JSON-encoded tuple of 4 strings: ["A", "B", "C", "D"]
    choicesJson: text("choices_json").notNull().default('["","","",""]'),
    // 0 | 1 | 2 | 3 | null (nullable while draft is incomplete)
    correctChoiceIndex: integer("correct_choice_index"),
    explanation: text("explanation").notNull().default(""),
  },
  (table) => [index("quiz_question_quiz_pos_idx").on(table.quizId, table.position)],
);

export const bankQuestion = sqliteTable(
  "bank_question",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    normalizedText: text("normalized_text").notNull(),
    choicesJson: text("choices_json").notNull(),
    correctChoiceIndex: integer("correct_choice_index").notNull(),
    category: text("category").notNull().default(""),
    explanation: text("explanation").notNull().default(""),
    savedAt: text("saved_at").notNull(),
    editedAt: text("edited_at"),
  },
  (table) => [
    index("bank_question_owner_idx").on(table.ownerId),
    index("bank_question_owner_norm_idx").on(table.ownerId, table.normalizedText),
  ],
);

export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  soundEnabled: integer("sound_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  // Stored as 0..100 integer for crisp persistence
  soundVolume: integer("sound_volume").notNull().default(65),
  showWelcome: integer("show_welcome", { mode: "boolean" })
    .notNull()
    .default(true),
  updatedAt: text("updated_at").notNull(),
});

export const userActivity = sqliteTable("user_activity", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  lastSignInAt: text("last_sign_in_at").notNull(),
});

export const blockedUser = sqliteTable(
  "blocked_user",
  {
    blockerId: text("blocker_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.blockerId, table.blockedId] })],
);

export const safetySubmission = sqliteTable("safety_submission", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  lastSubmittedAt: integer("last_submitted_at").notNull(),
});

export const adminNotice = sqliteTable("admin_notice", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  createdAt: text("created_at").notNull(),
  acknowledgedAt: text("acknowledged_at"),
  createdByUserId: text("created_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
});

export const aiGenerationQuota = sqliteTable("ai_generation_quota", {
  day: text("day").primaryKey(),
  requestCount: integer("request_count").notNull().default(0),
  questionCount: integer("question_count").notNull().default(0),
});

export const siteSettings = sqliteTable("site_settings", {
  id: text("id").primaryKey(),
  aiQuizEnabled: integer("ai_quiz_enabled", { mode: "boolean" }).notNull().default(false),
  updatedAt: text("updated_at").notNull(),
  updatedByUserId: text("updated_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
});

/**
 * Persistent live quiz run session (D1).
 * Tracks running scores, mystery tiles, current question, and full undo history
 * so a host can go back/undo without losing scores and resume from any device.
 */
export const quizSession = sqliteTable(
  "quiz_session",
  {
    id: text("id").primaryKey(),
    quizId: text("quiz_id")
      .notNull()
      .references(() => quiz.id, { onDelete: "cascade" }),
    hostUserId: text("host_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // 'active' | 'completed' | 'abandoned'
    status: text("status").notNull().default("active"),
    // 'classic' | 'party'
    playMode: text("play_mode").notNull().default("classic"),
    // Short 4-char uppercase join code for active Audience Party sessions (e.g. 'K7MP')
    joinCode: text("join_code"),
    // JSON-serialized PartyConfig (scoringStyle, nameMode, speedWindowSeconds, questionTimerSeconds)
    partyConfigJson: text("party_config_json"),
    blueTeamName: text("blue_team_name").notNull().default("Blue Team"),
    redTeamName: text("red_team_name").notNull().default("Red Team"),
    blueScore: integer("blue_score").notNull().default(0),
    redScore: integer("red_score").notNull().default(0),
    // 'blue' | 'red'
    activeTeam: text("active_team").notNull().default("blue"),
    // 'blue' | 'red' | 'random'
    starter: text("starter").notNull().default("random"),
    // 'standard' | 'mystery'
    scoringMode: text("scoring_mode").notNull().default("mystery"),
    // 'one' | 'keep'
    wrongMode: text("wrong_mode").notNull().default("keep"),
    questionIndex: integer("question_index").notNull().default(0),
    totalQuestions: integer("total_questions").notNull().default(0),
    // JSON-serialized live snapshot + undo history stack
    stateJson: text("state_json").notNull(),
    startedAt: text("started_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    completedAt: text("completed_at"),
  },
  (table) => [
    index("quiz_session_host_status_idx").on(table.hostUserId, table.status, table.updatedAt),
    index("quiz_session_host_quiz_status_idx").on(table.hostUserId, table.quizId, table.status),
    index("quiz_session_join_code_status_idx").on(table.joinCode, table.status),
  ],
);

export type UserRow = typeof user.$inferSelect;
export type SessionRow = typeof session.$inferSelect;
export type QuizRow = typeof quiz.$inferSelect;
export type QuizQuestionRow = typeof quizQuestion.$inferSelect;
export type BankQuestionRow = typeof bankQuestion.$inferSelect;
export type UserSettingsRow = typeof userSettings.$inferSelect;
export type QuizSessionRow = typeof quizSession.$inferSelect;
