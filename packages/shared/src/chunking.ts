import { classifyMime, type Category } from "./mime.js";

/** Stays under Telegram's 20 MB `getFile` limit whether MB means 10^6 or 2^20 bytes. */
export const CHUNK_SIZE_BYTES = 20_000_000;

export const MAX_FILE_SIZE_BYTES = 2_000_000_000;

export interface Chunk {
  index: number;
  offset: number;
  size: number;
}

export interface Manifest {
  version: 1;
  fileName: string;
  mimeType: string;
  category: Category;
  size: number;
  chunkSize: number;
  chunkCount: number;
  chunks: Chunk[];
}

export type ManifestResult = { ok: true; manifest: Manifest } | { ok: false; error: string };

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// Integer arithmetic, so there is no rounding error near Number.MAX_SAFE_INTEGER.
function countChunks(size: number, chunkSize: number): number {
  const rest = size % chunkSize;
  return (size - rest) / chunkSize + (rest > 0 ? 1 : 0);
}

export function planChunks(size: number, chunkSize = CHUNK_SIZE_BYTES): Chunk[] {
  if (!isPositiveSafeInteger(size) || !isPositiveSafeInteger(chunkSize)) {
    throw new RangeError("size and chunkSize must be positive safe integers");
  }
  return Array.from({ length: countChunks(size, chunkSize) }, (_, index) => {
    const offset = index * chunkSize;
    return { index, offset, size: Math.min(chunkSize, size - offset) };
  });
}

/** `index` is 0-based; part numbers in the name start at 1. */
export function chunkFileName(fileName: string, index: number, count: number): string {
  if (count === 1) return fileName;
  const width = Math.max(3, String(count).length);
  const pad = (n: number) => String(n).padStart(width, "0");
  return `${fileName}.part${pad(index + 1)}of${pad(count)}`;
}

export function buildManifest(file: {
  fileName: string;
  mimeType: string;
  size: number;
}): Manifest {
  const { fileName, mimeType, size } = file;
  const chunks = planChunks(size);
  return {
    version: 1,
    fileName,
    mimeType,
    category: classifyMime(mimeType, fileName),
    size,
    chunkSize: CHUNK_SIZE_BYTES,
    chunkCount: chunks.length,
    chunks,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks untrusted input. The returned manifest holds only the known properties. */
export function validateManifest(m: unknown): ManifestResult {
  const fail = (error: string): ManifestResult => ({ ok: false, error });

  if (!isRecord(m)) return fail("manifest must be an object");
  const { version, fileName, mimeType, category, size, chunkSize, chunkCount, chunks } = m;
  if (version !== 1) return fail("unsupported version");
  if (typeof fileName !== "string") return fail("fileName must be a string");
  if (typeof mimeType !== "string") return fail("mimeType must be a string");
  if (!isPositiveSafeInteger(size)) return fail("size must be a positive safe integer");
  if (!isPositiveSafeInteger(chunkSize)) return fail("chunkSize must be a positive safe integer");
  if (chunkSize > CHUNK_SIZE_BYTES) return fail("chunkSize is larger than one upload allows");

  const expectedCategory = classifyMime(mimeType, fileName);
  if (category !== expectedCategory) return fail("category does not match the file type");

  // Compare counts before planning, so a tiny input cannot make us allocate a huge plan.
  const count = countChunks(size, chunkSize);
  if (chunkCount !== count || !Array.isArray(chunks) || chunks.length !== count) {
    return fail("chunk count does not match size and chunkSize");
  }

  const expected = planChunks(size, chunkSize);
  for (const want of expected) {
    const got: unknown = chunks[want.index];
    if (
      !isRecord(got) ||
      got.index !== want.index ||
      got.offset !== want.offset ||
      got.size !== want.size
    ) {
      return fail(`chunk ${want.index} is inconsistent`);
    }
  }

  return {
    ok: true,
    manifest: {
      version,
      fileName,
      mimeType,
      category: expectedCategory,
      size,
      chunkSize,
      chunkCount: count,
      chunks: expected,
    },
  };
}
