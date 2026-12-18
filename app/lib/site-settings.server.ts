import { eq } from "drizzle-orm";

import { getDb, schema } from "./db.server";

const SITE_SETTINGS_ID = "site";

export async function getAiQuizEnabled(d1: D1Database): Promise<boolean> {
  const [settings] = await getDb(d1)
    .select({ enabled: schema.siteSettings.aiQuizEnabled })
    .from(schema.siteSettings)
    .where(eq(schema.siteSettings.id, SITE_SETTINGS_ID))
    .limit(1);
  return settings?.enabled ?? false;
}

export async function setAiQuizEnabled(
  d1: D1Database,
  enabled: boolean,
  adminUserId: string,
): Promise<void> {
  const now = new Date().toISOString();
  await getDb(d1)
    .insert(schema.siteSettings)
    .values({
      id: SITE_SETTINGS_ID,
      aiQuizEnabled: enabled,
      updatedAt: now,
      updatedByUserId: adminUserId,
    })
    .onConflictDoUpdate({
      target: schema.siteSettings.id,
      set: {
        aiQuizEnabled: enabled,
        updatedAt: now,
        updatedByUserId: adminUserId,
      },
    });
}
