import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { createTelegram, TelegramError, TelegramRateLimitError } from "./telegram.js";

const TOKEN = "test-bot-token";
const config = { token: TOKEN, chatId: "-1001" };

function fake(...responses: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, telegram: createTelegram(config, fetch as typeof globalThis.fetch) };
}

const ok = (result: unknown) => Response.json({ ok: true, result });
const sent = (extra: object) => ok({ message_id: 42, ...extra });
const data = new Uint8Array([1, 2, 3]);

async function failure(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected a failure");
}

/** Everything a log line could show. */
const everything = (error: Error) => `${inspect(error, { depth: 10 })} ${error.stack}`;

describe("sendDocument", () => {
  it("posts the bytes with sendDocument and type detection off", async () => {
    const { calls, telegram } = fake(sent({ document: { file_id: "doc-id" } }));
    expect(await telegram.sendDocument(data, "a.bin.part001of002")).toEqual({
      messageId: 42,
      fileId: "doc-id",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendDocument`);
    expect(calls[0]!.init.method).toBe("POST");
    const form = calls[0]!.init.body as FormData;
    expect(form.get("chat_id")).toBe("-1001");
    expect(form.get("disable_content_type_detection")).toBe("true");
    const document = form.get("document") as File;
    expect(document.name).toBe("a.bin.part001of002");
    expect(new Uint8Array(await document.arrayBuffer())).toEqual(data);
  });

  for (const kind of ["animation", "video", "audio", "sticker"]) {
    it(`takes the file id from ${kind} when there is no document`, async () => {
      const { telegram } = fake(sent({ [kind]: { file_id: `${kind}-id` } }));
      expect((await telegram.sendDocument(data, "a")).fileId).toBe(`${kind}-id`);
    });
  }

  it("fails when the reply holds no file", async () => {
    const { telegram } = fake(sent({}));
    await expect(telegram.sendDocument(data, "a")).rejects.toThrow(TelegramError);
  });
});

describe("getFileStream", () => {
  it("asks getFile and returns the download body unread", async () => {
    const body = new Response("chunk bytes");
    const { calls, telegram } = fake(ok({ file_path: "documents/file_1" }), body);
    const stream = await telegram.getFileStream("doc-id");
    expect(stream).toBe(body.body);
    expect(body.bodyUsed).toBe(false);
    expect(calls[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/getFile`);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ file_id: "doc-id" });
    expect(calls[1]!.url).toBe(`https://api.telegram.org/file/bot${TOKEN}/documents/file_1`);
  });

  it("passes the abort signal to both calls", async () => {
    const { calls, telegram } = fake(ok({ file_path: "p" }), new Response("x"));
    const { signal } = new AbortController();
    await telegram.getFileStream("doc-id", signal);
    expect(calls.map((call) => call.init.signal)).toEqual([signal, signal]);
  });
});

describe("errors never hold the token or a URL", () => {
  const leaky = new TypeError(`fetch failed for https://api.telegram.org/bot${TOKEN}/x`, {
    cause: new Error(`connect to /bot${TOKEN}`),
  });
  const described = () =>
    Response.json(
      { ok: false, description: `bad request https://api.telegram.org/bot${TOKEN}` },
      { status: 400 },
    );
  const cases: [string, (Response | Error)[]][] = [
    ["a network failure", [leaky]],
    ["an error reply", [described()]],
    ["a reply that is not JSON", [new Response(`<html>/bot${TOKEN}</html>`, { status: 502 })]],
    ["a download failure", [ok({ file_path: "p" }), leaky]],
    ["a download error status", [ok({ file_path: "p" }), new Response("no", { status: 404 })]],
  ];

  for (const [name, responses] of cases) {
    it(`after ${name}`, async () => {
      const { telegram } = fake(...responses);
      const error = await failure(telegram.getFileStream("doc-id"));
      expect(error).toBeInstanceOf(TelegramError);
      expect(everything(error)).not.toContain(TOKEN);
      expect(everything(error)).not.toContain("api.telegram.org");
    });
  }

  it("after a failed upload", async () => {
    const { telegram } = fake(leaky);
    const error = await failure(telegram.sendDocument(data, "a"));
    expect(error).toBeInstanceOf(TelegramError);
    expect(everything(error)).not.toContain(TOKEN);
  });
});

describe("rate limits", () => {
  it("throws a typed error with retry_after", async () => {
    const limited = Response.json(
      { ok: false, parameters: { retry_after: 17 } },
      { status: 429 },
    );
    const { telegram } = fake(limited);
    const error = await failure(telegram.sendDocument(data, "a"));
    expect(error).toBeInstanceOf(TelegramRateLimitError);
    expect((error as TelegramRateLimitError).retryAfter).toBe(17);
  });

  it("also for the file download", async () => {
    const { telegram } = fake(
      ok({ file_path: "p" }),
      new Response("slow down", { status: 429, headers: { "retry-after": "3" } }),
    );
    const error = await failure(telegram.getFileStream("doc-id"));
    expect((error as TelegramRateLimitError).retryAfter).toBe(3);
  });
});
