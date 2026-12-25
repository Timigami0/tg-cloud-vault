import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { reply, startApp, streamOf, until, type TestApp } from "./app.test-helper.js";
import { TelegramError } from "./telegram.js";

let t: TestApp;

beforeAll(async () => {
  t = await startApp();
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
const get = (id: string, init?: RequestInit) =>
  fetch(`${t.base}/files/${id}/content`, { ...init, headers: { cookie: t.cookie } });

/** The client must get an error: never a body that looks complete. */
async function expectFailedDownload(id: string) {
  const download = async () => {
    const response = await get(id);
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.arrayBuffer();
  };
  await expect(download()).rejects.toThrow();
}

describe("GET /files/:id/content", () => {
  it("sends the chunks in order with download headers", async () => {
    const id = await t.seed(["aaaa", "bbbb", "cc"], { name: 'né "x" (1)\'*.txt' });
    const response = await get(id);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-length")).toBe("10");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename=\"n_ _x_ (1)'*.txt\"; filename*=UTF-8''n%C3%A9%20%22x%22%20%281%29%27%2A.txt",
    );
    expect(await response.text()).toBe("aaaabbbbcc");
  });

  it("answers JSON, not a broken download, when the first fetch fails", async () => {
    const id = await t.seed(["aaaa"]);
    t.telegram.download = async () => {
      throw new TelegramError("test failure");
    };
    const response = await get(id);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });

  it("aborts a started response when a later fetch fails", async () => {
    const id = await t.seed(["aaaa", "bbbb"]);
    let calls = 0;
    t.telegram.download = async () => {
      if (calls++ === 0) return streamOf(bytes("aa"), bytes("aa"));
      await new Promise((resolve) => setTimeout(resolve, 100));
      throw new TelegramError("test failure");
    };
    const response = await get(id);
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
    expect((await fetch(`${t.base}/health`)).status).toBe(200);
  });

  it("aborts when a body breaks part way", async () => {
    const id = await t.seed(["aaaa", "bbbb"]);
    t.telegram.download = async () => {
      let sent = false;
      return new ReadableStream({
        async pull(controller) {
          if (sent) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            controller.error(new Error("connection reset"));
          } else {
            controller.enqueue(bytes("aa"));
            sent = true;
          }
        },
      });
    };
    await expectFailedDownload(id);
  });

  const mismatches: [string, string[][]][] = [
    ["a short first chunk", [["aaa"], ["bbbb"]]],
    ["a short last chunk", [["aaaa"], ["bb"]]],
    ["a long first chunk", [["aaaaX"], ["bbbb"]]],
    // The declared length has been reached here before the mismatch shows.
    ["extra bytes after the last chunk", [["aaaa"], ["bbbb", "X"]]],
  ];
  for (const [name, replies] of mismatches) {
    it(`aborts on ${name}`, async () => {
      const id = await t.seed(["aaaa", "bbbb"]);
      let calls = 0;
      t.telegram.download = async () => streamOf(...replies[calls++]!.map(bytes));
      await expectFailedDownload(id);
    });
  }

  it("never completes a started response when extra bytes follow the declared length", async () => {
    const id = await t.seed(["aaaa", "bbbb"]);
    const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
    let calls = 0;
    t.telegram.download = async () => {
      if (calls++ === 0) return streamOf(bytes("aa"), bytes("aa"));
      await pause();
      const pieces = ["bbbb", "X"];
      return new ReadableStream({
        async pull(controller) {
          const piece = pieces.shift();
          if (piece === undefined) return controller.close();
          if (piece === "X") await pause();
          controller.enqueue(bytes(piece));
        },
      });
    };
    const response = await get(id);
    expect(response.status).toBe(200);
    await expect(response.arrayBuffer()).rejects.toThrow();
  });

  it("reads only as fast as the client, one fetch at a time, and cancels on disconnect", async () => {
    const piece = 64 * 1024;
    const pieces = 300; // just under 20 MB per chunk
    const id = await t.seed(["x", "y"]);
    await t.db.query("UPDATE files SET chunk_size = $2, size_bytes = $3 WHERE id = $1", [
      id, piece * pieces, 2 * piece * pieces,
    ]);
    let pulled = 0;
    let cancelled = 0;
    t.telegram.download = async () => {
      let left = pieces;
      return new ReadableStream(
        {
          pull(controller) {
            if (left-- === 0) return controller.close();
            pulled++;
            controller.enqueue(new Uint8Array(piece));
          },
          cancel() {
            cancelled++;
          },
        },
        { highWaterMark: 0 },
      );
    };
    const client = new AbortController();
    const response = await get(id, { signal: client.signal });
    expect(response.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(t.telegram.fetched).toHaveLength(1);
    expect(pulled).toBeLessThan(pieces);
    client.abort();
    await until(() => cancelled === 1);
    expect(t.telegram.fetched).toHaveLength(1);
  });

  it("does not touch Telegram for HEAD", async () => {
    const id = await t.seed(["aaaa"]);
    const response = await get(id, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-length")).toBe("4");
    expect(t.telegram.fetched).toEqual([]);
  });

  it("accepts a signed URL for 5 minutes and rejects a tampered one, even with a session", async () => {
    const id = await t.seed(["aaaa"]);
    const { path } = await reply(t.api("POST", `/files/${id}/download-link`));
    expect(await (await fetch(`${t.base}${path}`)).text()).toBe("aaaa");
    const tampered = `${t.base}${path.slice(0, -2)}${path.endsWith("AA") ? "BB" : "AA"}`;
    expect((await fetch(tampered, { headers: { cookie: t.cookie } })).status).toBe(403);
    t.clock.offset = 5 * 60_000 + 1000;
    expect((await fetch(`${t.base}${path}`)).status).toBe(403);
  });
});
