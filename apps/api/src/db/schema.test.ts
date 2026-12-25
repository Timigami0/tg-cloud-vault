import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ClosableDb } from "./db.js";
import { migrate } from "./migrate.js";
import { createTestDb, } from "./test-server.test-helper.js";

let db: ClosableDb;

beforeAll(async () => {
  db = await createTestDb();
  await migrate(db);
});

beforeEach(async () => {
  await db.exec("TRUNCATE files, people CASCADE");
});

afterAll(async () => {
  await db.close();
});

const embedding = (size: number) => JSON.stringify(Array.from({ length: size }, () => 0.5));

const SHA = "0123456789abcdef".repeat(4);

async function insert(table: string, row: Record<string, unknown>) {
  const columns = Object.keys(row);
  const values = columns.map((_, i) => `$${i + 1}`);
  const [created] = await db.query<Record<string, unknown>>(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${values.join(", ")}) RETURNING *`,
    Object.values(row),
  );
  return created!;
}

const file = (extra: Record<string, unknown> = {}) =>
  insert("files", {
    file_name: "a.jpg",
    mime_type: "image/jpeg",
    category: "photos",
    size_bytes: 10,
    chunk_size: 10,
    chunk_count: 1,
    sha256: SHA,
    ...extra,
  });

const chunk = (fileId: unknown, extra: Record<string, unknown> = {}) =>
  insert("file_chunks", {
    file_id: fileId,
    chunk_index: 0,
    size_bytes: 10,
    telegram_message_id: 1,
    telegram_file_id: "test-file-id",
    ...extra,
  });

const thumbnail = (fileId: unknown, extra: Record<string, unknown> = {}) =>
  insert("thumbnails", { file_id: fileId, r2_key: "thumbs/a.webp", width: 10, height: 10, ...extra });

const face = (fileId: unknown, extra: Record<string, unknown> = {}) =>
  insert("faces", {
    file_id: fileId,
    embedding: embedding(128),
    box_x: 0,
    box_y: 0,
    box_width: 1,
    box_height: 1,
    ...extra,
  });

const count = async (table: string) =>
  (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n;

describe("schema", () => {
  it("has every table and column with the right type and nullability", async () => {
    const rows = await db.query<{ t: string; c: string; type: string; required: boolean }>(
      `SELECT c.relname AS t, a.attname AS c, format_type(a.atttypid, a.atttypmod) AS type,
              a.attnotnull AS required
         FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
          AND c.relname <> 'schema_migrations'
        ORDER BY c.relname, a.attnum`,
    );
    const actual: Record<string, string[]> = {};
    for (const row of rows) {
      (actual[row.t] ??= []).push(`${row.c} ${row.type}${row.required ? "" : " null"}`);
    }
    const ts = "created_at timestamp with time zone";
    expect(actual).toEqual({
      faces: [
        "id uuid", "file_id uuid", "person_id uuid null", "embedding vector(128)",
        "box_x real", "box_y real", "box_width real", "box_height real", ts,
      ],
      file_chunks: [
        "file_id uuid", "chunk_index integer", "size_bytes integer",
        "telegram_message_id bigint", "telegram_file_id text",
      ],
      files: [
        "id uuid", "file_name text", "mime_type text", "category text", "size_bytes bigint",
        "chunk_size integer", "chunk_count integer", "status text", ts, "sha256 text",
        "deleted_at timestamp with time zone null",
      ],
      people: ["id uuid", "name text null", ts],
      thumbnails: ["file_id uuid", "r2_key text", "width integer", "height integer", ts],
    });
    expect(rows.filter((row) => /url/i.test(row.c))).toEqual([]);
  });

  it("has the listing and face indexes", async () => {
    const rows = await db.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'",
    );
    const defs = rows.map((row) => row.indexdef.replace(/^.* USING btree /, ""));
    expect(defs).toContain("(category, created_at DESC, id) WHERE (deleted_at IS NULL)");
    expect(defs).toContain("(sha256)");
    expect(rows.map((row) => row.indexdef).filter((def) => /UNIQUE.*sha256/.test(def))).toEqual([]);
    expect(defs).toContain("(person_id)");
    expect(defs).toContain("(file_id)");
  });

  it("fills defaults and accepts valid rows", async () => {
    const created = await file();
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.status).toBe("pending");
    expect(created.created_at).toBeInstanceOf(Date);
    await chunk(created.id);
    await thumbnail(created.id);
    await face(created.id);
    await insert("people", { name: null });
    await file({ file_name: "x".repeat(255), category: "videos", status: "complete" });
    await file({ category: "zipped", chunk_size: 20_000_000 });
    await file({ category: "files", size_bytes: 5_000_000_000 });
  });

  it.each([
    ["an empty file name", { file_name: "" }],
    ["a long file name", { file_name: "x".repeat(256) }],
    ["no file name", { file_name: null }],
    ["no MIME type", { mime_type: null }],
    ["an unknown category", { category: "music" }],
    ["zero size", { size_bytes: 0 }],
    ["zero chunk size", { chunk_size: 0 }],
    ["a chunk size over 20 MB", { chunk_size: 20_000_001 }],
    ["zero chunks", { chunk_count: 0 }],
    ["an unknown status", { status: "done" }],
    ["no hash", { sha256: null }],
    ["a short hash", { sha256: "a".repeat(63) }],
    ["a long hash", { sha256: "a".repeat(65) }],
    ["an uppercase hash", { sha256: "A".repeat(64) }],
    ["a non-hex hash", { sha256: "g".repeat(64) }],
  ])("rejects a file with %s", async (_name, bad) => {
    await expect(file(bad)).rejects.toThrow(/constraint/);
  });

  it("soft-deletes a file and keeps its row and chunks", async () => {
    const created = await file();
    expect(created.deleted_at).toBeNull();
    await chunk(created.id);
    await db.query("UPDATE files SET deleted_at = now() WHERE id = $1", [created.id]);
    expect([await count("files"), await count("file_chunks")]).toEqual([1, 1]);
  });

  it("allows two files with the same hash", async () => {
    await file();
    await file();
    expect(await count("files")).toBe(2);
  });

  it.each([
    ["a negative index", { chunk_index: -1 }],
    ["zero size", { size_bytes: 0 }],
    ["a size over 20 MB", { size_bytes: 20_000_001 }],
    ["no message id", { telegram_message_id: null }],
    ["no file id", { telegram_file_id: null }],
    ["a URL as the file id", { telegram_file_id: "https://example.invalid/f" }],
  ])("rejects a chunk with %s", async (_name, bad) => {
    const { id } = await file();
    await expect(chunk(id, bad)).rejects.toThrow(/constraint/);
  });

  it("rejects a duplicate chunk index and a chunk without a file", async () => {
    const { id } = await file();
    await chunk(id);
    await expect(chunk(id)).rejects.toThrow(/duplicate key/);
    await expect(chunk("00000000-0000-0000-0000-000000000000")).rejects.toThrow(/foreign key/);
  });

  it.each([
    ["zero width", { width: 0 }],
    ["zero height", { height: 0 }],
    ["a URL as the key", { r2_key: "https://example.invalid/t.webp" }],
  ])("rejects a thumbnail with %s", async (_name, bad) => {
    const { id } = await file();
    await expect(thumbnail(id, bad)).rejects.toThrow(/constraint/);
  });

  it("allows one thumbnail per file and one file per key", async () => {
    const first = await file();
    const second = await file();
    await thumbnail(first.id);
    await expect(thumbnail(first.id, { r2_key: "other" })).rejects.toThrow(/duplicate key/);
    await expect(thumbnail(second.id)).rejects.toThrow(/duplicate key/);
  });

  it("rejects a person name over 100 characters", async () => {
    await insert("people", { name: "x".repeat(100) });
    await expect(insert("people", { name: "x".repeat(101) })).rejects.toThrow(/constraint/);
  });

  it.each([127, 129])("rejects an embedding with %i dimensions", async (size) => {
    const { id } = await file();
    await expect(face(id, { embedding: embedding(size) })).rejects.toThrow(/128 dimensions/);
  });

  it("deletes chunks, thumbnail and faces with their file", async () => {
    const { id } = await file();
    await chunk(id);
    await thumbnail(id);
    await face(id);
    await db.query("DELETE FROM files WHERE id = $1", [id]);
    expect([await count("file_chunks"), await count("thumbnails"), await count("faces")]).toEqual([
      0, 0, 0,
    ]);
  });

  it("keeps a face and clears its person when the person is deleted", async () => {
    const { id } = await file();
    const person = await insert("people", { name: "Test Person" });
    await face(id, { person_id: person.id });
    await db.query("DELETE FROM people WHERE id = $1", [person.id]);
    expect(await db.query("SELECT person_id FROM faces")).toEqual([{ person_id: null }]);
  });
});
