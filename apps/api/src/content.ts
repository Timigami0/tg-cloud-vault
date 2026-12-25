import { TelegramError, type Telegram } from "./telegram.js";
import { within } from "./timeout.js";

/**
 * The stored chunks as one stream, fetched one at a time and only as fast as it is read. It ends
 * cleanly only if every chunk had exactly its stored size; otherwise it errors, which makes the
 * server drop the connection.
 *
 * A fetch or read that makes no progress for `idleMs` aborts the download. Only waiting on
 * Telegram is timed: nothing is read while the client is not asking, and there is no total limit.
 *
 * The first fetch happens before this resolves, so its failure can still become an error reply.
 */
export async function contentStream(
  telegram: Telegram,
  chunks: { telegram_file_id: string; size_bytes: number }[],
  idleMs: number,
): Promise<ReadableStream<Uint8Array>> {
  const abort = new AbortController();
  let index = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let received = 0;
  // The newest piece is kept back until the next read shows that the chunk is not too long.
  // Without this, extra bytes would be noticed only after the declared length had been sent.
  let held: Uint8Array | undefined;

  const stalled = () => new TelegramError("Telegram download stalled");

  async function open() {
    const pending = telegram.getFileStream(chunks[index]!.telegram_file_id, abort.signal);
    const stream = await within(pending, idleMs, stalled).catch((error: unknown) => {
      // Should the body still turn up, let it go.
      pending.then((late) => late.cancel()).catch(() => {});
      throw error;
    });
    reader = stream.getReader();
    received = 0;
    if (abort.signal.aborted) await reader.cancel();
  }

  const stop = () => {
    abort.abort();
    reader?.cancel().catch(() => {});
  };

  async function next(controller: ReadableStreamDefaultController<Uint8Array>) {
    for (;;) {
      if (!reader) await open();
      const { done, value } = await within(reader!.read(), idleMs, stalled);
      const expected = chunks[index]!.size_bytes;
      if (done) {
        if (received !== expected) throw new TelegramError("a chunk is shorter than stored");
        if (held) controller.enqueue(held);
        held = undefined;
        reader = undefined;
        if (++index === chunks.length) controller.close();
        return;
      }
      received += value.length;
      if (received > expected) throw new TelegramError("a chunk is longer than stored");
      const ready = held;
      held = value;
      if (ready) return controller.enqueue(ready);
    }
  }

  await open().catch((error: unknown) => {
    stop();
    throw error;
  });
  return new ReadableStream(
    {
      async pull(controller) {
        try {
          await next(controller);
        } catch (error) {
          stop();
          // Only our own messages reach the log: others could hold the Telegram URL.
          controller.error(
            error instanceof TelegramError ? error : new TelegramError("Telegram download broke off"),
          );
        }
      },
      cancel: stop,
    },
    { highWaterMark: 0 },
  );
}
