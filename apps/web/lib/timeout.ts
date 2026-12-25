/** Rejects after `ms`, or on abort. The work itself is not cancelled. */
export function within<T>(work: Promise<T>, ms: number, what: string, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const end = (settle: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", aborted);
      settle();
    };
    const aborted = () => end(() => reject(signal!.reason as Error));
    const timer = setTimeout(() => end(() => reject(new Error(`${what} timed out`))), ms);
    signal?.addEventListener("abort", aborted);
    work.then(
      (value) => end(() => resolve(value)),
      (error: Error) => end(() => reject(error)),
    );
    if (signal?.aborted) aborted();
  });
}
