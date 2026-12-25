import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { chown, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { inject } from "vitest";
import { createPgDb, type ClosableDb } from "./db.js";

declare module "vitest" {
  interface ProvidedContext {
    pgAdminUrl: string;
  }
}

const run = promisify(execFile);

export interface TestServer {
  /** Connection string of a database that may create other databases. */
  url: string;
  stop(): Promise<void>;
}

type Env = { TEST_DATABASE_URL?: string; PG_BIN?: string };

function findBinDir(env: Env): string {
  const debian = "/usr/lib/postgresql";
  const versions = existsSync(debian)
    ? readdirSync(debian).sort((a, b) => Number(b) - Number(a))
    : [];
  const candidates = env.PG_BIN
    ? [env.PG_BIN]
    : [
        ...versions.map((version) => join(debian, version, "bin")),
        ...(process.env.PATH ?? "").split(":"),
      ];
  const found = candidates.find((dir) => existsSync(join(dir, "initdb")));
  if (!found) {
    throw new Error(
      "Postgres not found: set TEST_DATABASE_URL, or install Postgres with pgvector (PG_BIN)",
    );
  }
  return found;
}

/** Postgres refuses to run as root, so then the cluster belongs to the `postgres` user. */
async function clusterUser(): Promise<{ uid: number; gid: number } | undefined> {
  if (process.getuid?.() !== 0) return undefined;
  const passwd = await readFile("/etc/passwd", "utf8");
  const entry = passwd.split("\n").find((line) => line.startsWith("postgres:"));
  if (!entry) throw new Error("Postgres tests run as root need a `postgres` system user");
  const [, , uid, gid] = entry.split(":");
  return { uid: Number(uid), gid: Number(gid) };
}

/**
 * Uses TEST_DATABASE_URL if set. Otherwise starts a throwaway cluster in a temp dir, reachable
 * only through a Unix socket in that dir, and removes it on stop().
 */
export async function startTestServer(env: Env = process.env): Promise<TestServer> {
  if (env.TEST_DATABASE_URL) return { url: env.TEST_DATABASE_URL, stop: async () => {} };

  const bin = findBinDir(env);
  const user = await clusterUser();
  const dir = await mkdtemp(join(tmpdir(), "tgcv-pg-"));
  const data = join(dir, "data");
  // cwd: the postgres user may not be able to read the repo.
  const pgRun = (command: string, args: string[]) =>
    run(join(bin, command), args, { ...user, cwd: dir });
  try {
    if (user) await chown(dir, user.uid, user.gid);
    await pgRun("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
    const options = `-p 5432 -c listen_addresses='' -c unix_socket_directories='${dir}'`;
    await pgRun("pg_ctl", ["-D", data, "-l", join(dir, "log"), "-o", options, "-w", "start"]);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw new Error(`could not start a throwaway Postgres: ${(error as Error).message}`, {
      cause: error,
    });
  }
  return {
    url: `postgres://postgres@localhost:5432/postgres?host=${encodeURIComponent(dir)}`,
    async stop() {
      try {
        await pgRun("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

/** A new, empty database. close() drops it, and nothing else. */
export async function createTestDb(): Promise<ClosableDb> {
  const adminUrl = inject("pgAdminUrl");
  const name = `tgcv_test_${randomUUID().replaceAll("-", "")}`;
  const onAdmin = async (sql: string) => {
    const admin = createPgDb(adminUrl);
    try {
      await admin.exec(sql);
    } finally {
      await admin.close();
    }
  };
  await onAdmin(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = createPgDb(url.href);
  return {
    ...db,
    async close() {
      await db.close();
      await onAdmin(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}
