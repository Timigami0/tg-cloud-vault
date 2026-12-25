import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ClosableDb } from "./db.js";
import { createTestDb } from "./test-server.test-helper.js";

let db: ClosableDb;

beforeAll(async () => {
  db = await createTestDb();
});

afterAll(async () => {
  await db.close();
});

describe("a backend killed during a transaction", () => {
  it("fails the transaction without an uncaught error, and the pool keeps working", async () => {
    const uncaught: unknown[] = [];
    const record = (error: unknown) => uncaught.push(error);
    process.prependListener("uncaughtException", record);
    try {
      await expect(
        db.transaction(async (tx) => {
          const [row] = await tx.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
          await db.query("SELECT pg_terminate_backend($1)", [row!.pid]);
          // The client is idle here, so the error arrives as an 'error' event.
          await new Promise((resolve) => setTimeout(resolve, 200));
          await tx.query("SELECT 1");
        }),
      ).rejects.toThrow();
      expect(uncaught).toEqual([]);
      expect(await db.query("SELECT 1 AS one")).toEqual([{ one: 1 }]);
    } finally {
      process.removeListener("uncaughtException", record);
    }
  });
});
