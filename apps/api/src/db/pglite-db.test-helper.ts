import { PGlite, type Transaction } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import type { Db } from "./db.js";

export type TestDb = Db & { close(): Promise<void> };

/** A real Postgres with pgvector, in memory. For tests only. */
export async function createTestDb(): Promise<TestDb> {
  const pg = await PGlite.create({
    extensions: { vector },
    // node-postgres returns bigint as a string; do the same here so tests see what production sees.
    parsers: { 20: (value: string) => value },
  });
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await pg.query<T>(sql, params)).rows,
    exec: async (sql) => {
      await pg.exec(sql);
    },
    transaction: <T>(fn: (tx: Db) => Promise<T>) =>
      pg.transaction((tx) => fn(wrapTransaction(tx))) as Promise<T>,
    close: () => pg.close(),
  };
}

function wrapTransaction(tx: Transaction): Db {
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows,
    exec: async (sql) => {
      await tx.exec(sql);
    },
    transaction: async () => {
      throw new Error("nested transactions are not supported");
    },
  };
}
