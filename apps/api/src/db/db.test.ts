import { describe, expect, it } from "vitest";
import { pgDbFromPool, type PgPool } from "./db.js";

function fakePool(failOn: string[] = []) {
  const log: string[] = [];
  const releases: unknown[] = [];
  let connects = 0;
  const run = (who: string) => async (sql: string, params?: unknown[]) => {
    log.push(params ? `${who}:${sql} ${JSON.stringify(params)}` : `${who}:${sql}`);
    if (failOn.includes(sql)) throw new Error(`failed: ${sql}`);
    return { rows: [{ who }] };
  };
  const pool: PgPool = {
    query: run("pool"),
    connect: async () => {
      connects += 1;
      return { query: run("client"), release: (error?: unknown) => releases.push(error) };
    },
    end: async () => {
      log.push("end");
    },
  };
  return { pool, log, releases, connects: () => connects };
}

describe("pgDbFromPool", () => {
  it("returns rows and passes parameters to the pool", async () => {
    const { pool, log } = fakePool();
    const db = pgDbFromPool(pool);
    expect(await db.query("SELECT $1", [1])).toEqual([{ who: "pool" }]);
    await db.exec("SELECT 2");
    await db.close();
    expect(log).toEqual(["pool:SELECT $1 [1]", "pool:SELECT 2", "end"]);
  });

  it("runs a transaction on one client, commits and releases it", async () => {
    const { pool, log, releases, connects } = fakePool();
    const result = await pgDbFromPool(pool).transaction(async (tx) => {
      await tx.query("SELECT 1");
      await tx.exec("SELECT 2");
      return "done";
    });
    expect(result).toBe("done");
    expect(connects()).toBe(1);
    expect(log).toEqual(["client:BEGIN", "client:SELECT 1", "client:SELECT 2", "client:COMMIT"]);
    expect(releases).toEqual([undefined]);
  });

  it("rolls back and releases when the callback throws", async () => {
    const { pool, log, releases } = fakePool();
    await expect(
      pgDbFromPool(pool).transaction(async (tx) => {
        await tx.query("SELECT 1");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(log).toEqual(["client:BEGIN", "client:SELECT 1", "client:ROLLBACK"]);
    expect(releases).toEqual([undefined]);
  });

  it("discards the client and keeps the first error when the rollback fails", async () => {
    const { pool, releases } = fakePool(["SELECT 1", "ROLLBACK"]);
    await expect(
      pgDbFromPool(pool).transaction((tx) => tx.query("SELECT 1")),
    ).rejects.toThrow("failed: SELECT 1");
    expect(releases).toEqual([expect.objectContaining({ message: "failed: ROLLBACK" })]);
  });

  it("releases the client when BEGIN fails", async () => {
    const { pool, releases } = fakePool(["BEGIN"]);
    await expect(pgDbFromPool(pool).transaction(async () => 1)).rejects.toThrow("failed: BEGIN");
    expect(releases).toHaveLength(1);
  });

  it("refuses a nested transaction", async () => {
    const { pool } = fakePool();
    await expect(
      pgDbFromPool(pool).transaction((tx) => tx.transaction(async () => 1)),
    ).rejects.toThrow("nested");
  });
});
