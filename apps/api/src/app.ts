import {
  buildManifest, chunkFileName, MAX_BOX_VALUE, MAX_EMBEDDING_VALUE, MAX_FACES_PER_FILE,
  MAX_FILE_SIZE_BYTES, MAX_PERSON_NAME_LENGTH, EMBEDDING_LENGTH, planChunks,
  type CreateFileResponse, type DownloadLinkResponse, type FileListResponse,
  type PersonListResponse,
} from "@tgcv/shared";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import {
  createSession, LoginLimiter, passcodeMatches, SESSION_COOKIE, SESSION_SECONDS, signPath,
  verifySession, verifySignature,
} from "./auth.js";
import type { Config } from "./config.js";
import { contentStream } from "./content.js";
import type { Db } from "./db/db.js";
import * as files from "./files.js";
import { ApiError, notFound, readAtMost } from "./http.js";
import * as people from "./people.js";
import type { Storage } from "./storage.js";
import { TelegramError, TelegramRateLimitError, type Telegram } from "./telegram.js";

export interface AppDeps {
  db: Db;
  telegram: Telegram;
  storage: Storage;
  config: Config;
  now?: () => number;
  /** How long an upload may send nothing before it is aborted. */
  uploadIdleMs?: number;
  /** How long Telegram may send nothing before a download is aborted. */
  downloadIdleMs?: number;
}

const MAX_JSON_BYTES = 64 * 1024;
/** 50 descriptors of 128 numbers are about 150 kB. */
const MAX_FACES_JSON_BYTES = 512 * 1024;
/** Each upload holds up to one chunk (20 MB) in memory, on a 512 MB host. */
const MAX_UPLOADS = 4;
const UPLOAD_URL_SECONDS = 2 * 60 * 60;
const DOWNLOAD_URL_SECONDS = 5 * 60;
const IDLE_MS = 30_000;

const credentials = z.object({ passcode: z.string().min(1).max(1024) });

const fileName = z
  .string()
  .max(4096)
  // The UTF-8 round trip replaces lone surrogates, which cannot be stored or URL-encoded.
  .transform((name) => Buffer.from(name).toString().replace(/[\\/\p{Cc}]/gu, ""))
  .refine((name) => name !== "" && name !== "." && name !== ".." && [...name].length <= 255);

const newFile = z.object({
  fileName,
  mimeType: z.string().max(255).regex(/^\P{Cc}*$/u),
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

const uuid = z.uuid();

const cursor = z
  .string()
  .max(100)
  .transform((value) => Buffer.from(value, "base64url").toString().split("|"))
  .pipe(z.tuple([z.string().regex(/^\d{1,16}$/), uuid]))
  .transform(([createdUs, id]) => ({ createdUs, id }));

const listQuery = z.object({
  category: z.enum(["photos", "videos", "zipped", "files"]).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().min(1).max(100)).default(50),
  cursor: cursor.optional(),
});

const side = z.number().int().min(1).max(400);
/** JPEG is for browsers that cannot encode WebP from a canvas. */
const thumbnailType = z.enum(["image/webp", "image/jpeg"]);
const thumbnailSize = z.object({
  width: side,
  height: side,
  contentType: thumbnailType.default("image/webp"),
});
const thumbnailUpload = thumbnailSize.extend({
  contentType: thumbnailType,
  size: z.number().int().min(1).max(200_000),
});

const boxValue = z.number().min(0).max(MAX_BOX_VALUE);
const embeddingValue = z.number().min(-MAX_EMBEDDING_VALUE).max(MAX_EMBEDDING_VALUE);
const newFaces = z.object({
  faces: z
    .array(
      z.object({
        embedding: z.array(embeddingValue).length(EMBEDDING_LENGTH),
        box: z.object({ x: boxValue, y: boxValue, width: boxValue, height: boxValue }),
      }),
    )
    .max(MAX_FACES_PER_FILE),
});

const personName = z.object({
  name: z
    .string()
    .max(4096)
    .transform((name) => Buffer.from(name).toString().replace(/\p{Cc}/gu, "").trim())
    .refine((name) => name !== "" && [...name].length <= MAX_PERSON_NAME_LENGTH)
    .nullable(),
});

const merge = z.object({ sourceId: uuid.transform((id) => id.toLowerCase()) });

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const where = result.error.issues[0]?.path.join(".") || "request";
  throw new ApiError(400, `invalid ${where}`);
}

async function json<T>(c: Context, schema: z.ZodType<T>, max = MAX_JSON_BYTES): Promise<T> {
  const body = await readAtMost(c.req.raw.body, max, IDLE_MS);
  if (!body) throw new ApiError(413, "request body too large");
  let value: unknown;
  try {
    value = JSON.parse(body.toString());
  } catch {
    throw new ApiError(400, "invalid JSON");
  }
  return parse(schema, value);
}

/** The `:id` of a file or person route. */
function routeId(c: Context): string {
  const result = uuid.safeParse(c.req.param("id"));
  if (!result.success) throw notFound();
  return result.data.toLowerCase();
}

/** RFC 6266: a plain ASCII fallback, and the real name in the RFC 5987 form. */
function attachment(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function createApp(deps: AppDeps) {
  const { db, telegram, storage, config, now = Date.now } = deps;
  const { uploadIdleMs = IDLE_MS, downloadIdleMs = IDLE_MS } = deps;
  const app = new Hono();
  const limiter = new LoginLimiter();
  const uploads = new Map<string, Promise<unknown>>();
  let uploading = 0;

  async function liveFile(id: string) {
    const file = await files.findFile(db, id);
    if (!file) throw notFound();
    return file;
  }

  async function completeFile(id: string) {
    const file = await liveFile(id);
    if (file.status !== "complete") throw new ApiError(409, "upload not complete");
    return file;
  }

  app.use(async (c, next) => {
    const allowed = c.req.header("origin") === config.webOrigin;
    if (c.req.method === "OPTIONS") {
      return c.body(null, 204, {
        Vary: "Origin",
        ...(allowed && {
          "Access-Control-Allow-Origin": config.webOrigin,
          "Access-Control-Allow-Methods": "GET, PUT",
          "Access-Control-Allow-Headers": "content-type",
          "Access-Control-Max-Age": "600",
        }),
      });
    }
    await next();
    // After the handler, so error replies carry the headers too.
    c.res.headers.set("Cache-Control", "no-store");
    c.res.headers.append("Vary", "Origin");
    if (allowed) {
      c.res.headers.set("Access-Control-Allow-Origin", config.webOrigin);
      c.res.headers.set(
        "Access-Control-Expose-Headers",
        "Content-Disposition, Content-Length, Retry-After",
      );
    }
  });

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json({ error: error.message }, error.status, error.headers);
    }
    console.error(`${c.req.method} ${c.req.path} failed:`, error);
    if (error instanceof TelegramRateLimitError) {
      return c.json({ error: "Telegram is busy" }, 503, { "Retry-After": `${error.retryAfter}` });
    }
    if (error instanceof TelegramError) return c.json({ error: "Telegram request failed" }, 502);
    return c.json({ error: "internal error" }, 500);
  });

  app.notFound((c) => c.json({ error: "not found" }, 404));

  const requireOrigin = (c: Context) => {
    if (c.req.header("origin") !== config.webOrigin) throw new ApiError(403, "origin not allowed");
  };

  const checkSession = (c: Context) => {
    if (!verifySession(getCookie(c, SESSION_COOKIE), config, now())) {
      throw new ApiError(401, "sign in first");
    }
    if (c.req.method !== "GET" && c.req.method !== "HEAD") requireOrigin(c);
  };

  const session: MiddlewareHandler = async (c, next) => {
    checkSession(c);
    await next();
  };

  const checkSignature = (c: Context, method: "GET" | "PUT") => {
    const { exp = "", sig = "" } = c.req.query();
    if (!verifySignature(config, method, c.req.path, exp, sig, now())) {
      throw new ApiError(403, "link invalid or expired");
    }
  };

  app.get("/health", (c) => c.json({ ok: true }));

  app.post("/auth/login", async (c) => {
    requireOrigin(c);
    const { passcode } = await json(c, credentials);
    // No await from the check to the count, so parallel guesses cannot slip past the limit.
    const wait = limiter.retryAfter(now());
    if (wait > 0) throw new ApiError(429, "too many attempts", { "Retry-After": `${wait}` });
    if (!passcodeMatches(passcode, config.appPasscode)) {
      limiter.fail(now());
      throw new ApiError(401, "wrong passcode");
    }
    setCookie(c, SESSION_COOKIE, createSession(config, now()), {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION_SECONDS,
    });
    return c.body(null, 204);
  });

  app.post("/auth/logout", session, (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
    return c.body(null, 204);
  });

  app.get("/auth/session", session, (c) => c.json({ authenticated: true }));

  app.post("/files", session, async (c) => {
    const input = await json(c, newFile);
    // Before any planning, so a huge size costs nothing.
    if (input.size > MAX_FILE_SIZE_BYTES) throw new ApiError(413, "file too large");

    const duplicate = await files.findDuplicate(db, input.sha256, input.size);
    if (duplicate) {
      return c.json<CreateFileResponse>({ duplicate: await files.summarise(duplicate, storage) });
    }

    const manifest = buildManifest(input);
    const id = await files.insertPending(db, manifest, input.sha256);
    const chunkUploadUrls = manifest.chunks.map(({ index }) =>
      signPath(config, "PUT", `/files/${id}/chunks/${index}`, UPLOAD_URL_SECONDS, now()),
    );
    return c.json<CreateFileResponse>({ id, manifest, chunkUploadUrls }, 201);
  });

  app.put("/files/:id/chunks/:index", async (c) => {
    checkSignature(c, "PUT");
    const file = await liveFile(routeId(c));
    const index = Number(c.req.param("index"));
    const plan = planChunks(Number(file.size_bytes), file.chunk_size)[index];
    if (!plan || String(index) !== c.req.param("index")) throw notFound();

    const done = async () => {
      const complete = await files.completeIfAllStored(db, file.id);
      if (complete === undefined) throw notFound();
      return c.json({ index, complete });
    };

    // One upload per chunk at a time. A second request waits, then finds the chunk stored, or
    // does the upload itself if the first one failed.
    const key = `${file.id}/${index}`;
    for (;;) {
      const running = uploads.get(key);
      if (running) await running.catch(() => {});
      else if (await files.hasChunk(db, file.id, index)) return done();
      else if (!uploads.has(key)) break;
    }

    const length = c.req.header("content-length");
    if (length !== undefined && Number(length) !== plan.size) {
      throw new ApiError(400, "wrong chunk size");
    }
    // No await from here until the upload is registered.
    if (uploading >= MAX_UPLOADS) {
      throw new ApiError(503, "too many uploads, try again", { "Retry-After": "5" });
    }
    uploading++;

    const store = async () => {
      if (await files.hasChunk(db, file.id, index)) return;
      const data = await readAtMost(c.req.raw.body, plan.size, uploadIdleMs).catch((error) => {
        throw error instanceof ApiError ? error : new ApiError(400, "upload interrupted");
      });
      if (data?.length !== plan.size) throw new ApiError(400, "wrong chunk size");
      const name = chunkFileName(file.file_name, index, file.chunk_count);
      const sent = await telegram.sendDocument(data, name);
      await files.insertChunk(db, file.id, index, plan.size, sent);
    };
    const upload = store().finally(() => {
      uploading--;
      uploads.delete(key);
    });
    uploads.set(key, upload);
    await upload;
    return done();
  });

  async function filePage(query: z.infer<typeof listQuery> & { personId?: string }) {
    // One extra row shows whether there is a next page.
    const rows = await files.listFiles(db, { ...query, limit: query.limit + 1 });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      files: await Promise.all(page.map((row) => files.summarise(row, storage))),
      nextCursor:
        rows.length > query.limit && last
          ? Buffer.from(`${last.created_us}|${last.id}`).toString("base64url")
          : null,
    } satisfies FileListResponse;
  }

  app.get("/files", session, async (c) =>
    c.json(await filePage(parse(listQuery, c.req.query()))),
  );

  app.get("/files/:id", session, async (c) =>
    c.json(await files.summarise(await completeFile(routeId(c)), storage)),
  );

  app.delete("/files/:id", session, async (c) => {
    if (!(await files.softDelete(db, routeId(c)))) throw notFound();
    return c.body(null, 204);
  });

  app.post("/files/:id/download-link", session, async (c) => {
    const file = await completeFile(routeId(c));
    const chunks = await files.storedChunks(db, file.id);
    return c.json<DownloadLinkResponse>({
      path: signPath(config, "GET", `/files/${file.id}/content`, DOWNLOAD_URL_SECONDS, now()),
      size: Number(file.size_bytes),
      chunks: chunks.map((chunk, index) => ({ index, size: chunk.size_bytes })),
    });
  });

  app.get("/files/:id/content", async (c) => {
    // A request that carries a signature is judged by it alone.
    if (c.req.query("sig") === undefined) checkSession(c);
    else checkSignature(c, "GET");

    const file = await completeFile(routeId(c));
    const headers = {
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": attachment(file.file_name),
      "Content-Length": file.size_bytes,
    };
    if (c.req.raw.method === "HEAD") return c.body(null, 200, headers);

    const chunks = await files.storedChunks(db, file.id);
    if (chunks.length !== file.chunk_count) throw new Error(`file ${file.id} has missing chunks`);
    return c.body(await contentStream(telegram, chunks, downloadIdleMs), 200, headers);
  });

  app.post("/files/:id/thumbnail", session, async (c) => {
    const id = routeId(c);
    const { contentType, size } = await json(c, thumbnailUpload);
    await liveFile(id);
    const uploadUrl = await storage.presignPut(thumbnailKey(id, contentType), contentType, size);
    return c.json({ uploadUrl });
  });

  app.post("/files/:id/thumbnail/confirm", session, async (c) => {
    const id = routeId(c);
    const { width, height, contentType } = await json(c, thumbnailSize);
    await liveFile(id);
    await files.saveThumbnail(db, id, thumbnailKey(id, contentType), width, height);
    return c.body(null, 204);
  });

  app.post("/files/:id/faces", session, async (c) => {
    const { faces } = await json(c, newFaces, MAX_FACES_JSON_BYTES);
    await people.saveFaces(db, routeId(c), faces);
    return c.body(null, 204);
  });

  app.get("/people", session, async (c) =>
    c.json<PersonListResponse>({ people: await people.listPeople(db, storage) }),
  );

  app.get("/people/:id/files", session, async (c) => {
    const personId = routeId(c);
    const { limit, cursor } = parse(listQuery, c.req.query());
    if (!(await people.personExists(db, personId))) throw notFound();
    return c.json(await filePage({ personId, limit, cursor }));
  });

  app.patch("/people/:id", session, async (c) => {
    const id = routeId(c);
    const { name } = await json(c, personName);
    if (!(await people.renamePerson(db, id, name))) throw notFound();
    return c.body(null, 204);
  });

  app.post("/people/:id/merge", session, async (c) => {
    const id = routeId(c);
    const { sourceId } = await json(c, merge);
    if (sourceId === id) throw new ApiError(400, "cannot merge a person into themselves");
    await people.mergePeople(db, id, sourceId);
    return c.body(null, 204);
  });

  return app;
}

const thumbnailKey = (id: string, contentType: z.infer<typeof thumbnailType>) =>
  `thumbnails/${id.toLowerCase()}.${contentType === "image/jpeg" ? "jpg" : "webp"}`;
