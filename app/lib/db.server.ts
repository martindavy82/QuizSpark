import { drizzle } from "drizzle-orm/d1";
import * as schema from "../../database/schema";

/** Build a Drizzle client bound to the request's D1 database. */
export function getDb(db: D1Database) {
  return drizzle(db, { schema });
}

export { schema };
