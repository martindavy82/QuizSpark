import { defineConfig } from "drizzle-kit";

/**
 * Drizzle Kit config — generates SQL migrations from database/schema.ts.
 * Migrations are applied to D1 via Wrangler:
 *   Local:  npm run db:migrate:local
 *   Remote: npm run db:migrate:remote
 */
export default defineConfig({
  dialect: "sqlite",
  schema: "./database/schema.ts",
  out: "./drizzle/migrations",
});
