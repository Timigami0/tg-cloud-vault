import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClosableDb } from "./db.js";
import { migrate, runMigrateCli } from "./migrate.js";
import { createTestDb, } from "./test-server.test-helper.js";

let db: ClosableDb;
let dir: string;

beforeEach(async () => {
  db = await createTestDb();
  dir = await mkdtemp(join(tmpdir(), "migrations-"));
});

afterEach(async () => {
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const names = async () =>
  (await db.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name")).map(
    (row) => row.name,
  );

describe("migrate", () => {
  it("applies the repo migrations once and is a no-op the second time", async () => {
    expect(await migrate(db)).toEqual(["001_init.sql"]);
    expect(await migrate(db)).toEqual([]);
    expect(await names()).toEqual(["001_init.sql"]);
  });

  it("applies .sql files in name order and ignores other files", async () => {
    await writeFile(join(dir, "002_b.sql"), "INSERT INTO t VALUES (2);");
    await writeFile(join(dir, "001_a.sql"), "CREATE TABLE t (n int); INSERT INTO t VALUES (1);");
    await writeFile(join(dir, "notes.txt"), "not sql");
    expect(await migrate(db, dir)).toEqual(["001_a.sql", "002_b.sql"]);
    expect(await db.query("SELECT n FROM t ORDER BY n")).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it("rolls back a failing migration and leaves it unrecorded", async () => {
    await writeFile(join(dir, "001_ok.sql"), "CREATE TABLE ok (n int);");
    await writeFile(join(dir, "002_bad.sql"), "CREATE TABLE half (n int); SELECT * FROM missing;");
    await writeFile(join(dir, "003_later.sql"), "CREATE TABLE later (n int);");
    await expect(migrate(db, dir)).rejects.toThrow("missing");
    const tables = await db.query<{ ok: string | null; half: string | null; later: string | null }>(
      "SELECT to_regclass('ok') AS ok, to_regclass('half') AS half, to_regclass('later') AS later",
    );
    expect(tables).toEqual([{ ok: "ok", half: null, later: null }]);
    expect(await names()).toEqual(["001_ok.sql"]);
  });
});

describe("runMigrateCli", () => {
  const url = "postgres://test-user:test-password@db.invalid/test";

  it("fails without DATABASE_URL and never connects", async () => {
    const lines: string[] = [];
    const code = await runMigrateCli({}, (line) => lines.push(line), () => {
      throw new Error("must not connect");
    });
    expect(code).toBe(1);
    expect(lines).toEqual(["DATABASE_URL is not set"]);
  });

  it("migrates and closes the connection without printing the URL", async () => {
    const lines: string[] = [];
    let seen = "";
    let closed = false;
    const code = await runMigrateCli(
      { DATABASE_URL: url },
      (line) => lines.push(line),
      (connectionString) => {
        seen = connectionString;
        return {
          ...db,
          close: async () => {
            closed = true;
          },
        };
      },
    );
    expect(code).toBe(0);
    expect(seen).toBe(url);
    expect(closed).toBe(true);
    expect(lines).toEqual(["applied 001_init.sql", "migrations are up to date"]);
  });

  it("redacts the URL from an error message", async () => {
    const lines: string[] = [];
    const code = await runMigrateCli(
      { DATABASE_URL: url },
      (line) => lines.push(line),
      () => {
        throw new Error(`cannot use ${url}`);
      },
    );
    expect(code).toBe(1);
    expect(lines).toEqual(["migration failed: cannot use [redacted]"]);
  });
});
