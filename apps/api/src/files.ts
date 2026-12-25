import type { Category, FileSummary, Manifest } from "@tgcv/shared";
import type { Db } from "./db/db.js";
import type { Storage } from "./storage.js";

/** Every query for one file skips soft-deleted ones. */
export interface FileRow {
  id: string;
  file_name: string;
  mime_type: string;
  category: Category;
  size_bytes: string;
  chunk_size: number;
  chunk_count: number;
  status: "pending" | "complete";
  created_at: Date;
  /** `created_at` in microseconds: a `Date` would lose the last three digits. */
  created_us: string;
  r2_key: string | null;
}

export interface Cursor {
  createdUs: string;
  id: string;
}

const SELECT = `
  SELECT f.id, f.file_name, f.mime_type, f.category, f.size_bytes, f.chunk_size, f.chunk_count,
         f.status, f.created_at, (extract(epoch FROM f.created_at) * 1000000)::bigint AS created_us,
         t.r2_key
    FROM files f LEFT JOIN thumbnails t ON t.file_id = f.id
   WHERE f.deleted_at IS NULL`;

export async function findFile(db: Db, id: string): Promise<FileRow | undefined> {
  return (await db.query<FileRow>(`${SELECT} AND f.id = $1`, [id]))[0];
}

export async function findDuplicate(db: Db, sha256: string, size: number) {
  const sql = `${SELECT} AND f.status = 'complete' AND f.sha256 = $1 AND f.size_bytes = $2 LIMIT 1`;
  return (await db.query<FileRow>(sql, [sha256, size]))[0];
}

/** Newest first. The id breaks ties, so a page never skips or repeats a file. */
export async function listFiles(
  db: Db,
  {
    category,
    personId,
    limit,
    cursor,
  }: { category?: Category; personId?: string; limit: number; cursor?: Cursor },
): Promise<FileRow[]> {
  const params: unknown[] = [limit];
  let where = " AND f.status = 'complete'";
  if (category) where += ` AND f.category = $${params.push(category)}`;
  if (personId) {
    const person = `$${params.push(personId)}::uuid`;
    where += ` AND EXISTS (SELECT 1 FROM faces WHERE file_id = f.id AND person_id = ${person})`;
  }
  if (cursor) {
    const at = `timestamptz 'epoch' + $${params.push(cursor.createdUs)}::bigint * interval '1 microsecond'`;
    const id = `$${params.push(cursor.id)}::uuid`;
    where += ` AND (f.created_at < ${at} OR (f.created_at = ${at} AND f.id > ${id}))`;
  }
  return db.query<FileRow>(`${SELECT}${where} ORDER BY f.created_at DESC, f.id LIMIT $1`, params);
}

export async function insertPending(db: Db, manifest: Manifest, sha256: string): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `INSERT INTO files (file_name, mime_type, category, size_bytes, chunk_size, chunk_count, sha256)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      manifest.fileName, manifest.mimeType, manifest.category, manifest.size, manifest.chunkSize,
      manifest.chunkCount, sha256,
    ],
  );
  return row!.id;
}

export async function hasChunk(db: Db, fileId: string, index: number): Promise<boolean> {
  const sql = "SELECT 1 FROM file_chunks WHERE file_id = $1 AND chunk_index = $2";
  return (await db.query(sql, [fileId, index])).length > 0;
}

export async function insertChunk(
  db: Db,
  fileId: string,
  index: number,
  size: number,
  sent: { messageId: number; fileId: string },
): Promise<void> {
  await db.query(
    `INSERT INTO file_chunks (file_id, chunk_index, size_bytes, telegram_message_id, telegram_file_id)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (file_id, chunk_index) DO NOTHING`,
    [fileId, index, size, sent.messageId, sent.fileId],
  );
}

/**
 * Call after the chunk insert has committed: then whichever upload runs this last sees every
 * chunk. Returns whether the file is complete, or undefined if it has been deleted.
 */
export async function completeIfAllStored(db: Db, fileId: string): Promise<boolean | undefined> {
  await db.query(
    `UPDATE files SET status = 'complete'
      WHERE id = $1 AND status = 'pending' AND deleted_at IS NULL
        AND chunk_count = (SELECT count(*) FROM file_chunks WHERE file_id = $1)`,
    [fileId],
  );
  const sql = "SELECT status FROM files WHERE id = $1 AND deleted_at IS NULL";
  const [row] = await db.query<{ status: string }>(sql, [fileId]);
  return row && row.status === "complete";
}

export async function storedChunks(db: Db, fileId: string) {
  return db.query<{ telegram_file_id: string; size_bytes: number }>(
    `SELECT telegram_file_id, size_bytes FROM file_chunks
      WHERE file_id = $1 ORDER BY chunk_index`,
    [fileId],
  );
}

export async function softDelete(db: Db, id: string): Promise<boolean> {
  const sql = "UPDATE files SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id";
  return (await db.query(sql, [id])).length > 0;
}

export async function saveThumbnail(
  db: Db,
  fileId: string,
  key: string,
  width: number,
  height: number,
): Promise<void> {
  await db.query(
    `INSERT INTO thumbnails (file_id, r2_key, width, height) VALUES ($1, $2, $3, $4)
     ON CONFLICT (file_id) DO UPDATE
       SET r2_key = excluded.r2_key, width = excluded.width, height = excluded.height`,
    [fileId, key, width, height],
  );
}

export async function summarise(row: FileRow, storage: Storage): Promise<FileSummary> {
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    category: row.category,
    size: Number(row.size_bytes),
    createdAt: row.created_at.toISOString(),
    thumbnailUrl: row.r2_key ? await storage.presignGet(row.r2_key) : null,
  };
}
