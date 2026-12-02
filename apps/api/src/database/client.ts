import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://attendance:attendance@localhost:5433/attendance";

const sql = postgres(databaseUrl);

export const db = drizzle(sql, { schema });
export { sql };
