import { describe, expect, it } from "vitest";
import { createTestDb, startTestServer } from "./test-server.test-helper.js";

const exists = async (db: Awaited<ReturnType<typeof createTestDb>>, name: string) =>
  (await db.query("SELECT 1 FROM pg_database WHERE datname = $1", [name])).length === 1;

const current = async (db: Awaited<ReturnType<typeof createTestDb>>) =>
  (await db.query<{ name: string }>("SELECT current_database() AS name"))[0]!.name;

describe("startTestServer", () => {
  it("uses TEST_DATABASE_URL as given and starts nothing", async () => {
    const url = "postgres://test-user@db.invalid:5432/postgres";
    const server = await startTestServer({ TEST_DATABASE_URL: url });
    expect(server.url).toBe(url);
    await server.stop();
  });

  it("fails when there is no TEST_DATABASE_URL and no Postgres", async () => {
    await expect(startTestServer({ PG_BIN: "/nonexistent" })).rejects.toThrow("Postgres");
  });
});

describe("createTestDb", () => {
  it("creates a fresh database and drops only that one", async () => {
    const first = await createTestDb();
    const second = await createTestDb();
    const firstName = await current(first);
    const secondName = await current(second);
    expect(firstName).toMatch(/^tgcv_test_[0-9a-f]{32}$/);
    expect(secondName).not.toBe(firstName);
    await first.exec("CREATE TABLE only_here (n int)");
    expect(await second.query("SELECT to_regclass('only_here') AS t")).toEqual([{ t: null }]);
    await first.close();
    expect(await exists(second, firstName)).toBe(false);
    expect(await exists(second, "postgres")).toBe(true);
    await second.close();
  });
});
