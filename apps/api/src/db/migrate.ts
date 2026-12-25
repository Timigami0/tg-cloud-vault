import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ClosableDb, Db } from "./db.js";

// Two levels up from both src/db and dist/db is apps/api.
const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));

// Any fixed number: it stops two processes from migrating at the same time.
const LOCK = "SELECT pg_advisory_xact_lock(7245001)";

/** Applies pending *.sql files in name order, each in its own transaction. */
export async function migrate(db: Db, dir = MIGRATIONS_DIR): Promise<string[]> {
  await db.transaction(async (tx) => {
    await tx.query(LOCK);
    await tx.exec(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
  });

  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const name of files) {
    const sql = await readFile(join(dir, name), "utf8");
    await db.transaction(async (tx) => {
      await tx.query(LOCK);
      const done = await tx.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
      if (done.length > 0) return;
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      applied.push(name);
    });
  }
  return applied;
}

/** Returns the exit code. The connection string is never written to the log. */
export async function runMigrateCli(
  env: { DATABASE_URL?: string },
  log: (line: string) => void,
  createDb: (connectionString: string) => ClosableDb,
): Promise<number> {
  const url = env.DATABASE_URL;
  if (!url) {
    log("DATABASE_URL is not set");
    return 1;
  }
  let db: ClosableDb | undefined;
  try {
    db = createDb(url);
    for (const name of await migrate(db)) log(`applied ${name}`);
    log("migrations are up to date");
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`migration failed: ${message.replaceAll(url, "[redacted]")}`);
    return 1;
  } finally {
    await db?.close();
  }
}
