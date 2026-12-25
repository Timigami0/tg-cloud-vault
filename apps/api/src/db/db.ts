import pg from "pg";

export interface Db {
  query<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Runs one or more statements without parameters. */
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

export type ClosableDb = Db & { close(): Promise<void> };

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

/** The part of `pg.Pool` the adapter uses, so tests can pass a fake. */
export interface PgPool extends Queryable {
  connect(): Promise<
    Queryable & {
      release(error?: Error): void;
      on(event: "error", listener: (error: Error) => void): unknown;
      removeListener(event: "error", listener: (error: Error) => void): unknown;
    }
  >;
  end(): Promise<void>;
}

function statements(on: Queryable): Pick<Db, "query" | "exec"> {
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await on.query(sql, params)).rows as T[],
    exec: async (sql) => {
      await on.query(sql);
    },
  };
}

export function pgDbFromPool(pool: PgPool): ClosableDb {
  return {
    ...statements(pool),
    async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      let broken: Error | undefined;
      // The pool only listens on idle clients. Without this, losing the connection between two
      // queries would end the process.
      const onError = (error: Error) => {
        broken = error;
      };
      client.on("error", onError);
      try {
        await client.query("BEGIN");
        const result = await fn({
          ...statements(client),
          transaction: async () => {
            throw new Error("nested transactions are not supported");
          },
        });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          // The client is unusable: passing an error to release() discards it.
          broken = rollbackError as Error;
        }
        throw error;
      } finally {
        client.removeListener("error", onError);
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

export function createPgDb(connectionString: string): ClosableDb {
  const pool = new pg.Pool({ connectionString });
  // Without a listener, an error on an idle connection ends the process.
  pool.on("error", (error) => console.error(`database connection error: ${error.message}`));
  return pgDbFromPool(pool);
}
