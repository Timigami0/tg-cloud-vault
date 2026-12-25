import { choosePerson, type FaceInput, type PersonSummary } from "@tgcv/shared";
import type { Db } from "./db/db.js";
import { ApiError, notFound } from "./http.js";
import type { Storage } from "./storage.js";

// Changes to who is in which person happen one at a time, so two uploads of the same face
// cannot each create a person, and no face is added to a person being merged away.
const LOCK = "SELECT pg_advisory_xact_lock(7245002)";

/** Below this distance, a face sent again is the one already stored. */
const SAME_FACE_DISTANCE = 1e-6;

async function nearestPeople(tx: Db, vector: string, taken: string[]) {
  return tx.query<{ id: string; distance: number }>(
    `SELECT faces.person_id AS id, (avg(faces.embedding) <-> $1::vector)::float8 AS distance
       FROM faces JOIN files ON files.id = faces.file_id
      WHERE faces.person_id IS NOT NULL AND files.deleted_at IS NULL
        AND faces.person_id <> ALL($2::uuid[])
      GROUP BY faces.person_id ORDER BY distance LIMIT 1`,
    [vector, taken],
  );
}

/** Replaces the faces of one image, giving each to a person. */
export async function saveFaces(db: Db, fileId: string, faces: FaceInput[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(LOCK);
    const [file] = await tx.query<{ status: string; category: string }>(
      "SELECT status, category FROM files WHERE id = $1 AND deleted_at IS NULL",
      [fileId],
    );
    if (!file) throw notFound();
    if (file.status !== "complete") throw new ApiError(409, "upload not complete");
    if (file.category !== "photos") throw new ApiError(400, "not an image");

    const vectors = faces.map((face) => JSON.stringify(face.embedding));
    // A face that was here before keeps its person, so sending twice changes nothing and a
    // merge survives.
    const kept: (string | null)[] = [];
    for (const vector of vectors) {
      const [same] = await tx.query<{ person_id: string | null }>(
        `SELECT person_id FROM faces WHERE file_id = $1 AND (embedding <-> $2::vector) < $3
          LIMIT 1`,
        [fileId, vector, SAME_FACE_DISTANCE],
      );
      kept.push(same?.person_id ?? null);
    }
    const removed = await tx.query<{ person_id: string | null }>(
      "DELETE FROM faces WHERE file_id = $1 RETURNING person_id",
      [fileId],
    );

    // Two faces in one photo are two people. A wrong split can be merged; a wrong join cannot
    // be undone.
    const taken = new Set(kept.filter((id) => id !== null));
    for (const [index, { box }] of faces.entries()) {
      const vector = vectors[index]!;
      let person = kept[index] ?? choosePerson(await nearestPeople(tx, vector, [...taken]));
      if (!person) {
        const [row] = await tx.query<{ id: string }>(
          "INSERT INTO people DEFAULT VALUES RETURNING id",
        );
        person = row!.id;
      }
      taken.add(person);
      await tx.query(
        `INSERT INTO faces (file_id, person_id, embedding, box_x, box_y, box_width, box_height)
         VALUES ($1, $2, $3::vector, $4, $5, $6, $7)`,
        [fileId, person, vector, box.x, box.y, box.width, box.height],
      );
    }

    await tx.query(
      `DELETE FROM people p WHERE p.id = ANY($1::uuid[]) AND p.name IS NULL
          AND NOT EXISTS (SELECT 1 FROM faces WHERE faces.person_id = p.id)`,
      [removed.map((row) => row.person_id).filter(Boolean)],
    );
  });
}

/** Only people with a face on a file that is not deleted; counts and cover skip deleted ones. */
export async function listPeople(db: Db, storage: Storage): Promise<PersonSummary[]> {
  const rows = await db.query<{
    id: string;
    name: string | null;
    face_count: number;
    photo_count: number;
    r2_key: string | null;
  }>(
    `SELECT p.id, p.name, count(*)::int AS face_count,
            count(DISTINCT f.id)::int AS photo_count,
            (array_agg(t.r2_key ORDER BY f.created_at DESC, f.id)
               FILTER (WHERE t.r2_key IS NOT NULL))[1] AS r2_key
       FROM people p
       JOIN faces ON faces.person_id = p.id
       JOIN files f ON f.id = faces.file_id AND f.deleted_at IS NULL AND f.status = 'complete'
       LEFT JOIN thumbnails t ON t.file_id = f.id
      GROUP BY p.id ORDER BY photo_count DESC, p.created_at, p.id`,
  );
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      name: row.name,
      faceCount: row.face_count,
      photoCount: row.photo_count,
      thumbnailUrl: row.r2_key ? await storage.presignGet(row.r2_key) : null,
    })),
  );
}

export async function personExists(db: Db, id: string): Promise<boolean> {
  return (await db.query("SELECT 1 FROM people WHERE id = $1", [id])).length > 0;
}

export async function renamePerson(db: Db, id: string, name: string | null): Promise<boolean> {
  const sql = "UPDATE people SET name = $2 WHERE id = $1 RETURNING id";
  return (await db.query(sql, [id, name])).length > 0;
}

/** Moves every face of `sourceId` to `targetId`. The target keeps its name, if it has one. */
export async function mergePeople(db: Db, targetId: string, sourceId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query(LOCK);
    const found = await tx.query<{ id: string; name: string | null }>(
      "SELECT id, name FROM people WHERE id IN ($1, $2) FOR UPDATE",
      [targetId, sourceId],
    );
    if (found.length !== 2) throw notFound();
    await tx.query("UPDATE faces SET person_id = $1 WHERE person_id = $2", [targetId, sourceId]);
    const source = found.find((person) => person.id === sourceId)!;
    await tx.query("UPDATE people SET name = coalesce(name, $2) WHERE id = $1", [
      targetId,
      source.name,
    ]);
    await tx.query("DELETE FROM people WHERE id = $1", [sourceId]);
  });
}
