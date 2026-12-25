import { MAX_FILE_SIZE_BYTES, Sha256, type FaceInput } from "@tgcv/shared";
import { ApiError, type Api } from "./api";
import type { Thumbnail } from "./thumbnail";
import { within } from "./timeout";

export type UploadApi = Pick<
  Api,
  | "createFile"
  | "putChunk"
  | "thumbnailUpload"
  | "putThumbnail"
  | "thumbnailConfirm"
  | "saveFaces"
>;

export type Stage = "checking" | "uploading" | "thumbnail" | "faces";

export interface UploadOptions {
  api: UploadApi;
  makeThumbnail: (file: File) => Promise<Thumbnail | null>;
  /** Looks for faces in an image. */
  detectFaces?: (file: File) => Promise<FaceInput[]>;
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (stage: Stage, fraction: number) => void;
  signal?: AbortSignal;
  /** Limits for the optional work after the file is stored, so that one hang cannot stall. */
  timeouts?: Partial<typeof TIMEOUTS>;
}

/** `facesMs` includes downloading the models the first time. */
const TIMEOUTS = { decodeMs: 45_000, storeMs: 60_000, facesMs: 120_000 };

const HASH_SLICE_BYTES = 4_000_000;
const ATTEMPTS = 5;

/** Reads one slice at a time, so a large video is never in memory as a whole. */
export async function hashBlob(
  blob: Blob,
  options: {
    sliceSize?: number;
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<string> {
  const { sliceSize = HASH_SLICE_BYTES, onProgress, signal } = options;
  const hash = new Sha256();
  for (let at = 0; at < blob.size; at += sliceSize) {
    signal?.throwIfAborted();
    hash.update(new Uint8Array(await blob.slice(at, at + sliceSize).arrayBuffer()));
    onProgress?.(Math.min(1, (at + sliceSize) / blob.size));
  }
  return hash.digestHex();
}

/** `fetch` throws a TypeError when the network fails. */
const retryable = (error: unknown) =>
  error instanceof TypeError ||
  (error instanceof ApiError && (error.status === 503 || error.status === 408));

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function withRetry(
  attempt: () => Promise<void>,
  sleep: (ms: number) => Promise<void>,
  signal?: AbortSignal,
) {
  for (let tried = 1; ; tried++) {
    signal?.throwIfAborted();
    try {
      return await attempt();
    } catch (error) {
      if (tried === ATTEMPTS || signal?.aborted || !retryable(error)) throw error;
      const asked = error instanceof ApiError ? error.retryAfter : undefined;
      await sleep((asked ?? 2 ** (tried - 1)) * 1000);
    }
  }
}

export async function uploadFile(
  file: File,
  { api, makeThumbnail, detectFaces, sleep = wait, onProgress = () => {}, signal, timeouts }: UploadOptions,
): Promise<"done" | "duplicate"> {
  const limits = { ...TIMEOUTS, ...timeouts };
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > MAX_FILE_SIZE_BYTES) throw new Error("This file is larger than 2 GB.");

  onProgress("checking", 0);
  const sha256 = await hashBlob(file, {
    signal,
    onProgress: (fraction) => onProgress("checking", fraction),
  });
  signal?.throwIfAborted();
  const created = await api.createFile({
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
    sha256,
  });
  if ("duplicate" in created) return "duplicate";

  onProgress("uploading", 0);
  for (const { index, offset, size } of created.manifest.chunks) {
    const chunk = file.slice(offset, offset + size);
    await withRetry(
      () => api.putChunk(created.chunkUploadUrls[index]!, chunk, signal),
      sleep,
      signal,
    );
    onProgress("uploading", (offset + size) / file.size);
  }

  onProgress("thumbnail", 1);
  // The file is stored by now, so a missing thumbnail is not a failed upload.
  const store = new AbortController();
  try {
    const decoding = makeThumbnail(file);
    const thumbnail = await within(decoding, limits.decodeMs, "thumbnail decode", signal);
    if (thumbnail) {
      const { blob, ...size } = thumbnail;
      const send = async () => {
        const { uploadUrl } = await api.thumbnailUpload(created.id, { ...size, size: blob.size });
        await api.putThumbnail(uploadUrl, blob, store.signal);
        store.signal.throwIfAborted();
        await api.thumbnailConfirm(created.id, size);
      };
      await within(send(), limits.storeMs, "thumbnail upload", signal);
    }
  } catch (error) {
    store.abort();
    console.warn("thumbnail skipped:", error);
  }

  // Likewise for faces: the photo is in the library either way.
  if (detectFaces && created.manifest.category === "photos" && !signal?.aborted) {
    onProgress("faces", 1);
    try {
      const faces = await within(detectFaces(file), limits.facesMs, "face detection", signal);
      if (faces.length > 0) {
        const saving = api.saveFaces(created.id, faces);
        await within(saving, limits.storeMs, "saving faces", signal);
      }
    } catch (error) {
      console.warn("faces skipped:", error);
    }
  }
  return "done";
}
