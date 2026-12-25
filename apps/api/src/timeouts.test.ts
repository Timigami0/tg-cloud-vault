import { request } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gate, startApp, streamOf, until, type TestApp } from "./app.test-helper.js";

const IDLE_MS = 300;
let t: TestApp;

beforeAll(async () => {
  t = await startApp({ uploadIdleMs: IDLE_MS, downloadIdleMs: IDLE_MS });
});
beforeEach(async () => {
  await t.reset();
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterAll(async () => {
  await t.close();
});

const bytes = (text: string) => new TextEncoder().encode(text);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const get = (id: string) =>
  fetch(`${t.base}/files/${id}/content`, {
    headers: { cookie: t.cookie },
    signal: AbortSignal.timeout(3000),
  });
/** Fails fast if the request hangs, so "it errored" cannot be the test's own timeout. */
async function failsWithin(work: () => Promise<unknown>, ms: number) {
  const started = Date.now();
  await expect(work()).rejects.toThrow();
  expect(Date.now() - started).toBeLessThan(ms);
}

/** Sends two of four bytes, then nothing. Resolves with the reply status and connection end. */
function stalledPut(path: string) {
  let status: number | undefined;
  let closed = false;
  const half = request(`${t.base}${path}`, { method: "PUT", headers: { "content-length": "4" } });
  half.on("response", (response) => {
    status = response.statusCode;
    response.resume();
  });
  half.on("error", () => {});
  half.on("close", () => (closed = true));
  half.write(new Uint8Array(2));
  return { status: () => status, closed: () => closed, destroy: () => half.destroy() };
}

describe("a stalled upload", () => {
  it("is aborted, and frees its slot and its chunk", async () => {
    const data = [0, 1, 2, 3, 4].map((i) => new Uint8Array([i, 0, 0, 0]));
    const files = [];
    for (const piece of data) files.push(await t.create(piece));
    const stalled = files.slice(0, 4).map((f) => stalledPut(f.chunkUploadUrls[0]!));
    try {
      await until(() => stalled.every((s) => s.status() === 408 && s.closed()));
      // Every slot is free again, and so is the lock on a chunk that stalled.
      expect((await t.put(files[4]!.chunkUploadUrls[0]!, data[4]!)).status).toBe(200);
      expect((await t.put(files[0]!.chunkUploadUrls[0]!, data[0]!)).status).toBe(200);
    } finally {
      for (const s of stalled) s.destroy();
    }
  });

  it("does not hit a slow upload that keeps sending", async () => {
    const { chunkUploadUrls } = await t.create(bytes("abcdef"));
    let sent = 0;
    const body = new ReadableStream({
      async pull(controller) {
        await pause(IDLE_MS / 2);
        controller.enqueue(bytes("abcdef"[sent]!));
        if (++sent === 6) controller.close();
      },
    });
    const response = await fetch(`${t.base}${chunkUploadUrls[0]}`, {
      method: "PUT",
      body,
      duplex: "half",
    } as RequestInit);
    expect(response.status).toBe(200);
  });
});

describe("a stalled download", () => {
  it("answers 502 and aborts the fetch when Telegram never responds", async () => {
    const id = await t.seed(["aaaa"]);
    let signal: AbortSignal | undefined;
    t.telegram.download = (_id, given) => {
      signal = given;
      return new Promise(() => {});
    };
    const started = Date.now();
    expect((await get(id)).status).toBe(502);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(signal!.aborted).toBe(true);
  });

  it("drops the connection when a later chunk never arrives", async () => {
    const id = await t.seed(["aaaa", "bbbb"]);
    let calls = 0;
    t.telegram.download = async () =>
      calls++ === 0 ? streamOf(bytes("aa"), bytes("aa")) : new Promise(() => {});
    await failsWithin(async () => (await get(id)).arrayBuffer(), 2000);
  });

  it("drops the connection and cancels upstream when a body stops arriving", async () => {
    const id = await t.seed(["aaaa"]);
    let cancelled = false;
    t.telegram.download = async () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes("a"));
          controller.enqueue(bytes("a"));
        },
        cancel() {
          cancelled = true;
        },
      });
    await failsWithin(async () => (await get(id)).arrayBuffer(), 2000);
    expect(cancelled).toBe(true);
  });

  it("does not cap a slow but steady download", async () => {
    const id = await t.seed(["abcdef"]);
    t.telegram.download = async () => {
      let sent = 0;
      return new ReadableStream({
        async pull(controller) {
          await pause(IDLE_MS / 2);
          controller.enqueue(bytes("abcdef"[sent]!));
          if (++sent === 6) controller.close();
        },
      });
    };
    expect(await (await get(id)).text()).toBe("abcdef");
  });

  it("does not count time spent waiting for a slow client", async () => {
    const piece = 64 * 1024;
    const pieces = 256;
    const id = await t.seed(["x"]);
    await t.db.query("UPDATE files SET chunk_size = $2::int, size_bytes = $2::int WHERE id = $1", [
      id, piece * pieces,
    ]);
    await t.db.query("UPDATE file_chunks SET size_bytes = $2 WHERE file_id = $1", [
      id, piece * pieces,
    ]);
    let pulled = 0;
    t.telegram.download = async () =>
      new ReadableStream(
        {
          pull(controller) {
            if (pulled === pieces) return controller.close();
            pulled++;
            controller.enqueue(new Uint8Array(piece));
          },
        },
        { highWaterMark: 0 },
      );
    const response = await get(id);
    await pause(IDLE_MS * 3);
    expect(pulled).toBeLessThan(pieces);
    expect((await response.arrayBuffer()).byteLength).toBe(piece * pieces);
  });
});

describe("client disconnect", () => {
  it("cancels an upstream that is stalled", async () => {
    const patient = await startApp();
    try {
      const id = await patient.seed(["aaaa"]);
      let cancelled = false;
      let signal: AbortSignal | undefined;
      patient.telegram.download = async (_id, given) => {
        signal = given;
        return new ReadableStream({
          start(controller) {
            controller.enqueue(bytes("a"));
            controller.enqueue(bytes("a"));
          },
          cancel() {
            cancelled = true;
          },
        });
      };
      const client = new AbortController();
      const response = await fetch(`${patient.base}/files/${id}/content`, {
        headers: { cookie: patient.cookie },
        signal: client.signal,
      });
      expect(response.status).toBe(200);
      await pause(100);
      expect(cancelled).toBe(false);
      client.abort();
      // Well inside the default 30 s idle timeout, so only the disconnect can have done it.
      await until(() => cancelled);
      expect(signal!.aborted).toBe(true);
    } finally {
      await patient.close();
    }
  });
});

describe("a file deleted while its chunk is in flight", () => {
  it("stays pending and the upload answers 404", async () => {
    const data = bytes("hello vault");
    const { id, chunkUploadUrls } = await t.create(data);
    const held = gate();
    t.telegram.beforeSend = () => held.wait;
    const upload = t.put(chunkUploadUrls[0]!, data);
    await until(() => t.telegram.names.length === 1);
    expect((await t.api("DELETE", `/files/${id}`)).status).toBe(204);
    held.open();
    expect((await upload).status).toBe(404);
    const [row] = await t.db.query("SELECT status, deleted_at FROM files");
    expect(row).toMatchObject({ status: "pending", deleted_at: expect.any(Date) });
  });
});
