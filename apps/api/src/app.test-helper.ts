import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import type { FileSummary } from "@tgcv/shared";
import { createApp } from "./app.js";
import type { ClosableDb } from "./db/db.js";
import { migrate } from "./db/migrate.js";
import { createTestDb } from "./db/test-server.test-helper.js";
import type { Storage } from "./storage.js";
import type { Telegram } from "./telegram.js";
import { testConfig } from "./test-config.test-helper.js";

export const ORIGIN = testConfig.webOrigin;

/** The fields the tests read from any of the API's replies. */
interface Reply {
  manifest: object;
  chunkUploadUrls: string[];
  duplicate: FileSummary;
  files: FileSummary[];
  nextCursor: string | null;
  id: string;
  fileName: string;
  thumbnailUrl: string | null;
  path: string;
  size: number;
  chunks: { index: number; size: number }[];
}

export const reply = async (response: Response | Promise<Response>) =>
  (await (await response).json()) as Reply;

export class FakeTelegram implements Telegram {
  documents = new Map<string, Uint8Array>();
  names: string[] = [];
  fetched: string[] = [];
  /** Set to make uploads wait or fail. */
  beforeSend: () => Promise<void> = async () => {};
  /** Set to replace the download of a document. */
  download?: (fileId: string, signal?: AbortSignal) => Promise<ReadableStream<Uint8Array>>;

  async sendDocument(data: Uint8Array, fileName: string) {
    this.names.push(fileName);
    await this.beforeSend();
    const fileId = `test-file-${this.names.length}`;
    this.documents.set(fileId, new Uint8Array(data));
    return { messageId: this.names.length, fileId };
  }

  async getFileStream(fileId: string, signal?: AbortSignal) {
    this.fetched.push(fileId);
    if (this.download) return this.download(fileId, signal);
    const data = this.documents.get(fileId);
    if (!data) throw new Error(`no document ${fileId}`);
    return streamOf(data);
  }
}

export function streamOf(...pieces: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(new Uint8Array(piece));
      controller.close();
    },
  });
}

export const fakeStorage: Storage = {
  presignPut: async (key, contentType, size) =>
    `https://r2.example.test/${key}?put&type=${contentType}&size=${size}`,
  presignGet: async (key) => `https://r2.example.test/${key}?get`,
};

export const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

export async function startApp(idle: { uploadIdleMs?: number; downloadIdleMs?: number } = {}) {
  const db: ClosableDb = await createTestDb();
  await migrate(db);
  const clock = { offset: 0 };
  const telegram = new FakeTelegram();
  const app = createApp({
    db,
    telegram,
    storage: fakeStorage,
    config: testConfig,
    now: () => Date.now() + clock.offset,
    ...idle,
  });
  let server!: ReturnType<typeof serve>;
  const port = await new Promise<number>((resolve) => {
    server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (info: AddressInfo) =>
      resolve(info.port),
    );
  });
  const base = `http://127.0.0.1:${port}`;

  const login = async () => {
    const response = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ passcode: testConfig.appPasscode }),
    });
    return response.headers.get("set-cookie")!.split(";")[0]!;
  };
  const cookie = await login();

  /** A request as the web app sends it: through the proxy, with cookie and Origin. */
  const api = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });

  /** A request to a signed URL: from the browser, cross-origin, without the cookie. */
  const put = (path: string, data: Uint8Array) =>
    fetch(`${base}${path}`, {
      method: "PUT",
      headers: { origin: ORIGIN, "content-type": "application/octet-stream" },
      body: data as Uint8Array<ArrayBuffer>,
    });

  const create = async (data: Uint8Array, fileName = "a.bin", mimeType = "application/pdf") => {
    const response = await api("POST", "/files", {
      fileName,
      mimeType,
      size: data.length,
      sha256: sha256(data),
    });
    if (response.status !== 201) throw new Error(`create failed: ${response.status}`);
    return (await response.json()) as { id: string; chunkUploadUrls: string[] };
  };

  const upload = async (data: Uint8Array, fileName?: string, mimeType?: string) => {
    const created = await create(data, fileName, mimeType);
    for (const [index, url] of created.chunkUploadUrls.entries()) {
      const response = await put(url, data.subarray(index * 20_000_000, (index + 1) * 20_000_000));
      if (response.status !== 200) throw new Error(`upload failed: ${response.status}`);
    }
    return created.id;
  };

  /** Inserts a complete file with small chunks, so downloads can be tested with little data. */
  const seed = async (
    pieces: string[],
    extra: { name?: string; category?: string; createdAt?: string; status?: string } = {},
  ) => {
    const id = randomUUID();
    const size = pieces.reduce((sum, piece) => sum + piece.length, 0);
    await db.query(
      `INSERT INTO files (id, file_name, mime_type, category, size_bytes, chunk_size, chunk_count,
                          status, sha256, created_at)
       VALUES ($1, $2, 'text/plain', $3, $4, $5, $6, $7, $8, coalesce($9::timestamptz, now()))`,
      [
        id, extra.name ?? "seed.txt", extra.category ?? "files", size, pieces[0]!.length,
        pieces.length, extra.status ?? "complete", sha256(pieces.join("")), extra.createdAt ?? null,
      ],
    );
    for (const [index, piece] of pieces.entries()) {
      const fileId = `seed-${id}-${index}`;
      telegram.documents.set(fileId, new TextEncoder().encode(piece));
      await db.query(
        `INSERT INTO file_chunks VALUES ($1, $2, $3, $4, $5)`,
        [id, index, piece.length, index + 1, fileId],
      );
    }
    return id;
  };

  const reset = async () => {
    await db.exec("TRUNCATE files, people CASCADE");
    telegram.documents.clear();
    telegram.names = [];
    telegram.fetched = [];
    telegram.beforeSend = async () => {};
    telegram.download = undefined;
    clock.offset = 0;
  };

  const close = async () => {
    (server as Server).closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  };

  return { base, db, telegram, clock, cookie, api, put, create, upload, seed, reset, close };
}

export type TestApp = Awaited<ReturnType<typeof startApp>>;

export function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { open, wait };
}

export async function until(done: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if (await done()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("timed out waiting");
}
