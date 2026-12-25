import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gate, ORIGIN, reply, sha256, startApp, until, type TestApp } from "./app.test-helper.js";
import { testConfig } from "./test-config.test-helper.js";

let t: TestApp;

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await t.close();
});

const ID = "3f1c2b60-0000-4000-8000-000000000000";
const PROTECTED: [string, string][] = [
  ["GET", "/auth/session"],
  ["POST", "/auth/logout"],
  ["POST", "/files"],
  ["GET", "/files"],
  ["GET", `/files/${ID}`],
  ["DELETE", `/files/${ID}`],
  ["POST", `/files/${ID}/download-link`],
  ["GET", `/files/${ID}/content`],
  ["POST", `/files/${ID}/thumbnail`],
  ["POST", `/files/${ID}/thumbnail/confirm`],
];

const login = (passcode: unknown, origin: string | undefined = ORIGIN) =>
  fetch(`${t.base}/auth/login`, {
    method: "POST",
    headers: { ...(origin ? { origin } : {}), "content-type": "application/json" },
    body: JSON.stringify({ passcode }),
  });

const fileRows = () => t.db.query<{ id: string; deleted_at: Date | null }>("SELECT * FROM files");
const small = new TextEncoder().encode("hello vault");
const newFile = { fileName: "a.txt", mimeType: "text/plain", size: 11, sha256: sha256(small) };

describe("access", () => {
  it("answers GET /health without a session", async () => {
    const response = await fetch(`${t.base}/health`);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("requires the session cookie on every protected route", async () => {
    for (const [method, path] of PROTECTED) {
      for (const cookie of ["", "tgcv_session=1.forged"]) {
        const response = await fetch(`${t.base}${path}`, {
          method,
          headers: { origin: ORIGIN, cookie },
        });
        expect(response.status, `${method} ${path}`).toBe(401);
        expect(await response.json()).toEqual({ error: expect.any(String) });
      }
    }
  });

  it("answers 404 as JSON for an unknown route", async () => {
    const response = await t.api("GET", "/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found" });
  });

  it("requires a signature for chunk uploads, even with a session", async () => {
    const { id } = await t.create(small);
    const response = await t.api("PUT", `/files/${id}/chunks/0`, "hello vault");
    expect(response.status).toBe(403);
    expect(t.telegram.names).toEqual([]);
  });

  it("sets a locked-down session cookie for the right passcode", async () => {
    const response = await login(testConfig.appPasscode);
    expect(response.status).toBe(204);
    const cookie = response.headers.get("set-cookie")!;
    for (const part of ["tgcv_session=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=2592000"]) {
      expect(cookie).toContain(part);
    }
    expect(cookie).not.toContain(testConfig.appPasscode);
    expect((await t.api("GET", "/auth/session")).status).toBe(200);
  });

  it("rejects a wrong or missing passcode", async () => {
    expect((await login("wrong-passcode")).status).toBe(401);
    expect((await login(undefined)).status).toBe(400);
    expect((await login("x".repeat(2000))).status).toBe(400);
  });

  it("clears the cookie on logout", async () => {
    const response = await t.api("POST", "/auth/logout");
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(/tgcv_session=;.*Max-Age=0/);
  });

  it("expires the session after 30 days", async () => {
    t.clock.offset = 31 * 24 * 60 * 60_000;
    expect((await t.api("GET", "/files")).status).toBe(401);
  });

  it("requires Origin to be the web app for login and cookie-authenticated writes", async () => {
    for (const origin of [undefined, "https://evil.example.test", `${ORIGIN}.evil.test`, "null"]) {
      expect((await login(testConfig.appPasscode, origin ?? "")).status, String(origin)).toBe(403);
      for (const [method, path] of PROTECTED.filter(([method]) => method !== "GET")) {
        const response = await fetch(`${t.base}${path}`, {
          method,
          headers: { cookie: t.cookie, ...(origin ? { origin } : {}) },
        });
        expect(response.status, `${method} ${path} ${origin}`).toBe(403);
      }
    }
    expect(await fileRows()).toEqual([]);
  });

  it("allows cross-origin requests from the web app only", async () => {
    const preflight = (origin: string) =>
      fetch(`${t.base}/files/${ID}/chunks/0`, {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "PUT" },
      });
    const allowed = await preflight(ORIGIN);
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(allowed.headers.get("access-control-allow-methods")).toContain("PUT");
    expect(allowed.headers.get("access-control-allow-headers")).toContain("content-type");
    expect(allowed.headers.get("access-control-allow-credentials")).toBeNull();
    const refused = await preflight("https://evil.example.test");
    expect(refused.headers.get("access-control-allow-origin")).toBeNull();

    const error = await fetch(`${t.base}/files`, { headers: { origin: ORIGIN } });
    expect(error.status).toBe(401);
    expect(error.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe("POST /files", () => {
  it("creates a pending file and returns the manifest and signed chunk URLs", async () => {
    const size = 20_000_001;
    const response = await t.api("POST", "/files", { ...newFile, mimeType: "video/mp4", size });
    expect(response.status).toBe(201);
    const body = await reply(response);
    expect(body.manifest).toMatchObject({ category: "videos", size, chunkCount: 2 });
    expect(body.chunkUploadUrls).toHaveLength(2);
    expect(body.chunkUploadUrls[1]).toMatch(
      new RegExp(`^/files/${body.id}/chunks/1\\?exp=\\d+&sig=[\\w-]+$`),
    );
    const [row] = await t.db.query("SELECT * FROM files");
    expect(row).toMatchObject({ status: "pending", category: "videos", size_bytes: String(size) });
    const listed = await reply(t.api("GET", "/files"));
    expect(listed.files).toEqual([]);
  });

  it("removes path separators and control characters from the name", async () => {
    await t.api("POST", "/files", { ...newFile, fileName: "../..\\x\u0000\n\u007fé 😀.txt\ud800" });
    const [row] = await t.db.query<{ file_name: string }>("SELECT file_name FROM files");
    expect(row!.file_name).toBe("....xé 😀.txt\ufffd");
  });

  const invalid: [string, unknown][] = [
    ["no body", undefined],
    ["not JSON", "{"],
    ["an array", []],
    ["a name of only separators", { ...newFile, fileName: "//\\\n" }],
    ["a name of dots", { ...newFile, fileName: ".." }],
    ["a name over 255 characters", { ...newFile, fileName: "a".repeat(256) }],
    ["a control character in the type", { ...newFile, mimeType: "text/\u0000" }],
    ["a size of zero", { ...newFile, size: 0 }],
    ["a fractional size", { ...newFile, size: 1.5 }],
    ["a size as text", { ...newFile, size: "11" }],
    ["a short hash", { ...newFile, sha256: "ab" }],
    ["an upper-case hash", { ...newFile, sha256: newFile.sha256.toUpperCase() }],
  ];
  for (const [name, body] of invalid) {
    it(`rejects ${name}`, async () => {
      expect((await t.api("POST", "/files", body)).status).toBe(400);
      expect(await fileRows()).toEqual([]);
    });
  }

  it("rejects a file over the size limit, however large", async () => {
    for (const size of [2_000_000_001, Number.MAX_SAFE_INTEGER]) {
      expect((await t.api("POST", "/files", { ...newFile, size })).status).toBe(413);
    }
    expect((await t.api("POST", "/files", { ...newFile, size: 2_000_000_000 })).status).toBe(201);
  });

  it("caps JSON bodies at 64 KB", async () => {
    const body = { ...newFile, padding: "x".repeat(70_000) };
    expect((await t.api("POST", "/files", body)).status).toBe(413);
  });

  it("returns the stored file instead of a duplicate", async () => {
    const id = await t.upload(small);
    const response = await t.api("POST", "/files", newFile);
    expect(response.status).toBe(200);
    expect((await reply(response)).duplicate).toMatchObject({ id, size: 11 });
    expect(await fileRows()).toHaveLength(1);
  });

  it("does not count a pending, deleted or different-size file as a duplicate", async () => {
    await t.create(small);
    expect((await t.api("POST", "/files", newFile)).status).toBe(201);
    const id = await t.upload(small);
    expect((await t.api("POST", "/files", { ...newFile, size: 12 })).status).toBe(201);
    await t.api("DELETE", `/files/${id}`);
    expect((await t.api("POST", "/files", newFile)).status).toBe(201);
  });
});

describe("PUT /files/:id/chunks/:index", () => {
  it("round-trips a two-chunk file byte for byte", async () => {
    const data = new Uint8Array(20_000_003);
    for (let i = 0; i < data.length; i++) data[i] = (i * 31 + (i >> 16)) & 0xff;
    const { id, chunkUploadUrls } = await t.create(data, "big.bin");
    const first = await t.put(chunkUploadUrls[0]!, data.subarray(0, 20_000_000));
    expect(await first.json()).toEqual({ index: 0, complete: false });
    expect(first.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect((await t.api("GET", `/files/${id}/content`)).status).toBe(409);
    expect((await t.api("POST", `/files/${id}/download-link`)).status).toBe(409);
    expect((await t.api("GET", `/files/${id}`)).status).toBe(409);
    const last = await t.put(chunkUploadUrls[1]!, data.subarray(20_000_000));
    expect(await last.json()).toEqual({ index: 1, complete: true });
    expect(t.telegram.names).toEqual(["big.bin.part001of002", "big.bin.part002of002"]);

    const linkResponse = await t.api("POST", `/files/${id}/download-link`);
    const link = await reply(linkResponse);
    expect(link.size).toBe(data.length);
    expect(link.chunks).toEqual([
      { index: 0, size: 20_000_000 },
      { index: 1, size: 3 },
    ]);
    // As the browser does it for a ZIP: cross-origin, no cookie.
    const download = await fetch(`${t.base}${link.path}`, { headers: { origin: ORIGIN } });
    expect(download.status).toBe(200);
    expect(download.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const bytes = Buffer.from(await download.arrayBuffer());
    expect(bytes.length).toBe(data.length);
    expect(bytes.equals(data)).toBe(true);
  });

  const wrongSizes: [string, number][] = [["short", 10], ["long", 12], ["empty", 0]];
  for (const [name, length] of wrongSizes) {
    it(`rejects a ${name} body`, async () => {
      const { chunkUploadUrls } = await t.create(small);
      expect((await t.put(chunkUploadUrls[0]!, new Uint8Array(length))).status).toBe(400);
      expect(t.telegram.names).toEqual([]);
      expect((await t.put(chunkUploadUrls[0]!, small)).status).toBe(200);
    });
  }

  it("enforces the size of a body sent without Content-Length", async () => {
    const { chunkUploadUrls } = await t.create(small);
    for (const length of [5, 12, 3_000_000]) {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(length));
          controller.close();
        },
      });
      const response = await fetch(`${t.base}${chunkUploadUrls[0]}`, {
        method: "PUT",
        body,
        duplex: "half",
      } as RequestInit);
      expect(response.status, String(length)).toBe(400);
    }
    expect(t.telegram.names).toEqual([]);
  });

  it("never allocates more than the planned chunk size for a longer body", async () => {
    const planned = 3_000_001;
    const { chunkUploadUrls } = await t.create(new Uint8Array(planned));
    const allocate = vi.spyOn(Buffer, "allocUnsafe");
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(planned + 100_000));
        controller.close();
      },
    });
    const response = await fetch(`${t.base}${chunkUploadUrls[0]}`, {
      method: "PUT",
      body,
      duplex: "half",
    } as RequestInit);
    expect(response.status).toBe(400);
    const large = allocate.mock.calls.map(([size]) => size).filter((size) => size > 1_000_000);
    expect(large).toEqual([planned]);
  });

  it("rejects a tampered, reused or expired signature", async () => {
    const data = new Uint8Array(20_000_001);
    const { id, chunkUploadUrls } = await t.create(data);
    const url = chunkUploadUrls[1]!;
    const bad = [
      url.slice(0, -2) + (url.endsWith("AA") ? "BB" : "AA"),
      url.replace("/chunks/1", "/chunks/0"),
      url.replace(/exp=(\d+)/, (_, exp) => `exp=${Number(exp) + 60}`),
      url.replace(id, ID),
      url.split("?")[0]!,
    ];
    for (const path of bad) {
      expect((await t.put(path, new Uint8Array(1))).status, path).toBe(403);
    }
    t.clock.offset = 2 * 60 * 60_000 - 60_000;
    expect((await t.put(url, new Uint8Array(1))).status).toBe(200);
    t.clock.offset = 2 * 60 * 60_000 + 1000;
    expect((await t.put(url, new Uint8Array(1))).status).toBe(403);
  });

  it("stores a chunk once when it is sent again", async () => {
    const { chunkUploadUrls } = await t.create(small);
    for (let i = 0; i < 2; i++) {
      const response = await t.put(chunkUploadUrls[0]!, small);
      expect(await response.json()).toEqual({ index: 0, complete: true });
    }
    expect(t.telegram.names).toHaveLength(1);
  });

  it("uploads once when two requests for one chunk overlap", async () => {
    const { chunkUploadUrls } = await t.create(small);
    const held = gate();
    t.telegram.beforeSend = () => held.wait;
    const both = [t.put(chunkUploadUrls[0]!, small), t.put(chunkUploadUrls[0]!, small)];
    await until(() => t.telegram.names.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    held.open();
    expect((await Promise.all(both)).map((r) => r.status)).toEqual([200, 200]);
    expect(t.telegram.names).toHaveLength(1);
  });

  it("lets the waiting request upload when the first one fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { chunkUploadUrls } = await t.create(small);
    const held = gate();
    let calls = 0;
    t.telegram.beforeSend = async () => {
      if (calls++ > 0) return;
      await held.wait;
      throw new Error("test upload failure");
    };
    const both = [t.put(chunkUploadUrls[0]!, small), t.put(chunkUploadUrls[0]!, small)];
    await until(() => t.telegram.names.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    held.open();
    expect((await Promise.all(both)).map((r) => r.status).sort()).toEqual([200, 500]);
    expect(t.telegram.names).toHaveLength(2);
  });

  it("allows four uploads at a time", async () => {
    const files: { chunkUploadUrls: string[] }[] = [];
    for (let i = 0; i < 5; i++) files.push(await t.create(new Uint8Array([i])));
    const held = gate();
    t.telegram.beforeSend = () => held.wait;
    const running = files.slice(0, 4).map((f, i) => t.put(f.chunkUploadUrls[0]!, new Uint8Array([i])));
    await until(() => t.telegram.names.length === 4);
    const refused = await t.put(files[4]!.chunkUploadUrls[0]!, new Uint8Array([4]));
    expect(refused.status).toBe(503);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    held.open();
    expect((await Promise.all(running)).map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect((await t.put(files[4]!.chunkUploadUrls[0]!, new Uint8Array([4]))).status).toBe(200);
  });

  it("releases the slot when Telegram fails, and maps rate limits to 503", async () => {
    const { TelegramError, TelegramRateLimitError } = await import("./telegram.js");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { chunkUploadUrls } = await t.create(small);
    for (let i = 0; i < 6; i++) {
      t.telegram.beforeSend = async () => {
        throw new TelegramError("test failure");
      };
      expect((await t.put(chunkUploadUrls[0]!, small)).status).toBe(502);
    }
    t.telegram.beforeSend = async () => {
      throw new TelegramRateLimitError(17);
    };
    const limited = await t.put(chunkUploadUrls[0]!, small);
    expect(limited.status).toBe(503);
    expect(limited.headers.get("retry-after")).toBe("17");
    t.telegram.beforeSend = async () => {};
    expect((await t.put(chunkUploadUrls[0]!, small)).status).toBe(200);
  });

  it("releases the slot when the client disconnects mid-body", async () => {
    const { request } = await import("node:http");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const files: { chunkUploadUrls: string[] }[] = [];
    for (let i = 0; i < 5; i++) files.push(await t.create(new Uint8Array([i, 0, 0, 0])));
    for (const f of files.slice(0, 4)) {
      const half = request(`${t.base}${f.chunkUploadUrls[0]}`, {
        method: "PUT",
        headers: { "content-length": "4" },
      });
      half.on("error", () => {});
      half.write(new Uint8Array(2));
      await new Promise((resolve) => setTimeout(resolve, 50));
      half.destroy();
    }
    await until(async () => {
      const response = await t.put(files[4]!.chunkUploadUrls[0]!, new Uint8Array([4, 0, 0, 0]));
      return response.status === 200;
    });
    expect(t.telegram.names).toHaveLength(1);
  });

  it("answers 404 for a chunk index or file that does not exist", async () => {
    const { signPath } = await import("./auth.js");
    const { id } = await t.create(small);
    for (const path of [
      `/files/${id}/chunks/1`, `/files/${id}/chunks/x`, `/files/${id}/chunks/01`,
      `/files/${ID}/chunks/0`, `/files/nope/chunks/0`,
    ]) {
      const signed = signPath(testConfig, "PUT", path, 60, Date.now());
      expect((await t.put(signed, small)).status, path).toBe(404);
    }
  });
});

describe("listing", () => {
  const names = async (query: string) => {
    const response = await t.api("GET", `/files${query}`);
    expect(response.status).toBe(200);
    return reply(response);
  };

  it("pages newest first without gaps, also across equal and near-equal timestamps", async () => {
    const at = "2026-01-02T03:04:05.";
    for (const [name, micro] of [["a", "000001"], ["b", "000002"], ["c", "000002"], ["d", "000002"], ["e", "000003"]]) {
      await t.seed(["x"], { name, createdAt: `${at}${micro}Z` });
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof names>> = await names(
        `?limit=2${cursor ? `&cursor=${cursor}` : ""}`,
      );
      seen.push(...page.files.map((f) => f.fileName));
      cursor = page.nextCursor;
    } while (cursor && seen.length < 10);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(seen[0]).toBe("e");
    expect(seen[4]).toBe("a");
  });

  it("returns a summary and filters by category", async () => {
    const id = await t.seed(["abc"], { name: "p", category: "photos", createdAt: "2026-01-02T03:04:05Z" });
    await t.seed(["x"], { name: "f" });
    await t.seed(["x"], { name: "pending", status: "pending" });
    const page = await names("?category=photos");
    expect(page).toEqual({
      files: [
        {
          id,
          fileName: "p",
          mimeType: "text/plain",
          category: "photos",
          size: 3,
          createdAt: "2026-01-02T03:04:05.000Z",
          thumbnailUrl: null,
        },
      ],
      nextCursor: null,
    });
    expect((await reply(t.api("GET", `/files/${id}`))).fileName).toBe("p");
  });

  it("returns 50 by default and up to 100", async () => {
    for (let i = 0; i < 101; i++) await t.seed(["x"]);
    expect((await names("")).files).toHaveLength(50);
    expect((await names("?limit=100")).files).toHaveLength(100);
  });

  it("rejects bad query values", async () => {
    for (const query of [
      "?limit=0", "?limit=101", "?limit=1.5", "?limit=x", "?category=music", "?cursor=nonsense",
      `?cursor=${Buffer.from("1|not-a-uuid").toString("base64url")}`,
      `?cursor=${Buffer.from(`99999999999999999999|${ID}`).toString("base64url")}`,
    ]) {
      expect((await t.api("GET", `/files${query}`)).status, query).toBe(400);
    }
  });
});

describe("DELETE /files/:id", () => {
  it("soft-deletes: the row and chunks stay, and the file is gone everywhere", async () => {
    const { id, chunkUploadUrls } = await t.create(small);
    await t.put(chunkUploadUrls[0]!, small);
    const link = await reply(t.api("POST", `/files/${id}/download-link`));
    expect((await t.api("DELETE", `/files/${id}`)).status).toBe(204);

    const [row] = await fileRows();
    expect(row!.deleted_at).toBeInstanceOf(Date);
    expect(await t.db.query("SELECT * FROM file_chunks")).toHaveLength(1);
    expect((await reply(t.api("GET", "/files"))).files).toEqual([]);
    for (const [method, path, body] of [
      ["GET", `/files/${id}`],
      ["DELETE", `/files/${id}`],
      ["GET", `/files/${id}/content`],
      ["POST", `/files/${id}/download-link`],
      ["POST", `/files/${id}/thumbnail`, { width: 1, height: 1, contentType: "image/webp", size: 1 }],
      ["POST", `/files/${id}/thumbnail/confirm`, { width: 1, height: 1 }],
    ] as const) {
      expect((await t.api(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    expect((await fetch(`${t.base}${link.path}`)).status).toBe(404);
    expect((await t.put(chunkUploadUrls[0]!, small)).status).toBe(404);
  });

  it("answers 404 for an id that is not a uuid", async () => {
    for (const [method, path] of PROTECTED.filter(([, path]) => path.includes(ID))) {
      for (const bad of ["1", "x'; DROP TABLE files;--"]) {
        const response = await t.api(method, path.replace(ID, encodeURIComponent(bad)));
        expect(response.status, `${method} ${path} ${bad}`).toBe(404);
      }
    }
  });
});

describe("thumbnails", () => {
  const request = { width: 400, height: 300, contentType: "image/webp", size: 200_000 };

  it("presigns an upload under a server-chosen key, then records it", async () => {
    const id = await t.seed(["x"], { category: "photos" });
    const response = await t.api("POST", `/files/${id}/thumbnail`, { ...request, key: "evil" });
    expect(await response.json()).toEqual({
      uploadUrl: `https://r2.example.test/thumbnails/${id}.webp?put&type=image/webp&size=200000`,
    });
    expect(await t.db.query("SELECT * FROM thumbnails")).toEqual([]);
    for (const size of [{ width: 400, height: 300 }, { width: 100, height: 50 }]) {
      expect((await t.api("POST", `/files/${id}/thumbnail/confirm`, size)).status).toBe(204);
    }
    const [row] = await t.db.query("SELECT * FROM thumbnails");
    expect(row).toMatchObject({ r2_key: `thumbnails/${id}.webp`, width: 100, height: 50 });
    const { files } = await reply(t.api("GET", "/files"));
    expect(files[0]!.thumbnailUrl).toBe(`https://r2.example.test/thumbnails/${id}.webp?get`);
    expect((await reply(t.api("GET", `/files/${id}`))).thumbnailUrl).toBe(files[0]!.thumbnailUrl);
  });

  it("takes a JPEG under a .jpg key, for browsers that cannot encode WebP", async () => {
    const id = await t.seed(["x"], { category: "photos" });
    const jpeg = { ...request, contentType: "image/jpeg" };
    const response = await t.api("POST", `/files/${id}/thumbnail`, jpeg);
    expect(await response.json()).toEqual({
      uploadUrl: `https://r2.example.test/thumbnails/${id}.jpg?put&type=image/jpeg&size=200000`,
    });
    const confirm = (body: object) => t.api("POST", `/files/${id}/thumbnail/confirm`, body);
    const size = { width: 40, height: 30 };
    expect((await confirm({ ...size, contentType: "image/jpeg" })).status).toBe(204);
    const stored = async () => (await t.db.query<{ r2_key: string }>("SELECT * FROM thumbnails"))[0]!.r2_key;
    expect(await stored()).toBe(`thumbnails/${id}.jpg`);
    // Without a type it is WebP, and the newest confirm decides the key.
    expect((await confirm(size)).status).toBe(204);
    expect(await stored()).toBe(`thumbnails/${id}.webp`);
    expect((await confirm({ ...size, contentType: "image/png" })).status).toBe(400);
  });

  it("rejects anything but a small WebP or JPEG", async () => {
    const id = await t.seed(["x"]);
    for (const bad of [
      { width: 401 }, { height: 0 }, { width: 1.5 }, { contentType: "image/png" }, { size: 200_001 },
      { size: 0 },
    ]) {
      const response = await t.api("POST", `/files/${id}/thumbnail`, { ...request, ...bad });
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    const confirm = await t.api("POST", `/files/${id}/thumbnail/confirm`, { width: 401, height: 1 });
    expect(confirm.status).toBe(400);
  });
});

describe("errors", () => {
  it("hides internals and keeps serving", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const query = vi.spyOn(t.db, "query").mockRejectedValueOnce(new Error("relation secret_table"));
    const response = await t.api("GET", "/files");
    expect(response.status).toBe(500);
    expect(await response.text()).toBe('{"error":"internal error"}');
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(log).toHaveBeenCalled();
    query.mockRestore();
    expect((await t.api("GET", "/files")).status).toBe(200);
  });
});

describe("login limit", () => {
  // The limiter is process-wide, so each test starts after the earlier failures have expired.
  it("counts parallel guesses one by one", async () => {
    t.clock.offset = 20 * 60_000;
    const statuses = await Promise.all(
      Array.from({ length: 30 }, async () => (await login("wrong-passcode")).status),
    );
    expect(statuses.filter((status) => status === 401)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(20);
  });

  it("refuses logins after 10 failures, but not existing sessions", async () => {
    t.clock.offset = 40 * 60_000;
    for (let i = 0; i < 10; i++) await login("wrong-passcode");
    const refused = await login(testConfig.appPasscode);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(800);
    expect(refused.headers.get("set-cookie")).toBeNull();
    expect((await t.api("GET", "/files")).status).toBe(200);
    t.clock.offset = 55 * 60_000 + 1000;
    expect((await login(testConfig.appPasscode)).status).toBe(204);
  });
});
