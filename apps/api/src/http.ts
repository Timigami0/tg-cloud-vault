import { within } from "./timeout.js";

export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 408 | 409 | 413 | 429 | 503,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const notFound = () => new ApiError(404, "not found");

/** How far past the limit a body is still read, and thrown away. */
const MAX_DISCARD_BYTES = 64 * 1024 * 1024;

/**
 * Reads a body into one buffer of at most `max` bytes, or returns undefined if it is longer.
 * The excess is discarded unstored: a connection with an unread body gets closed, which can lose
 * the error reply and breaks the client's next request on it.
 *
 * Fails with 408 if nothing arrives for `idleMs`; a slow body that keeps arriving is not limited.
 */
export async function readAtMost(
  body: ReadableStream<Uint8Array> | null,
  max: number,
  idleMs: number,
): Promise<Buffer | undefined> {
  const buffer = Buffer.allocUnsafe(max);
  let length = 0;
  if (body) {
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await within(
          reader.read(),
          idleMs,
          () => new ApiError(408, "upload stalled", { Connection: "close" }),
        );
        if (done) break;
        if (length + value.length <= max) buffer.set(value, length);
        length += value.length;
        if (length > max + MAX_DISCARD_BYTES) break;
      }
    } finally {
      reader.releaseLock();
    }
  }
  return length > max ? undefined : buffer.subarray(0, length);
}
