import { and, eq } from "drizzle-orm";

import { getDb, schema } from "./db.server";

export async function listBlockedUsers(d1: D1Database, userId: string) {
  return getDb(d1)
    .select({ id: schema.user.id, name: schema.user.name })
    .from(schema.blockedUser)
    .innerJoin(schema.user, eq(schema.blockedUser.blockedId, schema.user.id))
    .where(eq(schema.blockedUser.blockerId, userId));
}

export async function isUserBlocked(d1: D1Database, userId: string, ownerId: string) {
  const rows = await getDb(d1)
    .select({ id: schema.blockedUser.blockedId })
    .from(schema.blockedUser)
    .where(and(eq(schema.blockedUser.blockerId, userId), eq(schema.blockedUser.blockedId, ownerId)))
    .limit(1);
  return rows.length > 0;
}

export async function blockUser(d1: D1Database, userId: string, ownerId: string) {
  await getDb(d1).insert(schema.blockedUser).values({
    blockerId: userId,
    blockedId: ownerId,
    createdAt: new Date().toISOString(),
  }).onConflictDoNothing();
}

export async function unblockUser(d1: D1Database, userId: string, ownerId: string) {
  await getDb(d1).delete(schema.blockedUser).where(
    and(eq(schema.blockedUser.blockerId, userId), eq(schema.blockedUser.blockedId, ownerId)),
  );
}

export async function reserveSafetySubmission(d1: D1Database, userId: string) {
  const now = Date.now();
  const row = await d1.prepare(`
    INSERT INTO safety_submission (user_id, last_submitted_at) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET last_submitted_at = excluded.last_submitted_at
    WHERE safety_submission.last_submitted_at <= ?
    RETURNING user_id
  `).bind(userId, now, now - 60_000).first();
  return Boolean(row);
}
