/** Numbers in a face-api descriptor. */
export const EMBEDDING_LENGTH = 128;
export const MAX_FACES_PER_FILE = 50;
/** Descriptor values are around 1 at most; this only keeps absurd ones out of the database. */
export const MAX_EMBEDDING_VALUE = 100;
export const MAX_BOX_VALUE = 1_000_000;
/** Euclidean distance up to which a face belongs to an existing person. */
export const SAME_PERSON_DISTANCE = 0.55;
export const MAX_PERSON_NAME_LENGTH = 100;

/** In pixels of the original image. */
export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A face as the browser sends it. Embeddings go to the API and never come back. */
export interface FaceInput {
  embedding: number[];
  box: FaceBox;
}

export interface PersonSummary {
  id: string;
  name: string | null;
  faceCount: number;
  photoCount: number;
  /** A photo of the person. Short-lived, so never store it. */
  thumbnailUrl: string | null;
}

export interface PersonListResponse {
  people: PersonSummary[];
}

const numberUpTo = (value: unknown, min: number, max: number) =>
  typeof value === "number" && value >= min && value <= max;

export function isFaceInput(value: unknown): value is FaceInput {
  const face = value as Partial<FaceInput> | null;
  const box = face?.box;
  return (
    Array.isArray(face?.embedding) &&
    face.embedding.length === EMBEDDING_LENGTH &&
    face.embedding.every((n) => numberUpTo(n, -MAX_EMBEDDING_VALUE, MAX_EMBEDDING_VALUE)) &&
    !!box &&
    [box.x, box.y, box.width, box.height].every((n) => numberUpTo(n, 0, MAX_BOX_VALUE))
  );
}

/**
 * Which person a face belongs to, given the distance to each person's centroid: the nearest one
 * within the threshold, or null for a new person.
 */
export function choosePerson(candidates: { id: string; distance: number }[]): string | null {
  let best: { id: string; distance: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.distance > SAME_PERSON_DISTANCE) continue;
    if (!best || candidate.distance < best.distance) best = candidate;
  }
  return best?.id ?? null;
}
