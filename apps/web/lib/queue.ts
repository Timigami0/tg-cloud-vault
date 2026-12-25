import type { Stage } from "./upload";

export interface UploadItem {
  key: number;
  name: string;
  stage: "waiting" | Stage | "done" | "duplicate" | "error";
  fraction: number;
  error?: string;
}

type Run = (
  file: File,
  onProgress: (stage: Stage, fraction: number) => void,
  signal: AbortSignal,
) => Promise<"done" | "duplicate">;

export const isFinished = ({ stage }: UploadItem) =>
  stage === "done" || stage === "duplicate" || stage === "error";

/** Uploads one file at a time. `items()` returns a new array only when something changed. */
export function createUploadQueue(run: Run) {
  let items: UploadItem[] = [];
  let waiting: { key: number; file: File }[] = [];
  let nextKey = 0;
  let working = false;
  let abort = new AbortController();
  const listeners = new Set<() => void>();

  const publish = (next: UploadItem[]) => {
    items = next;
    listeners.forEach((listener) => listener());
  };
  const change = (key: number, patch: Partial<UploadItem>) =>
    publish(items.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  async function work() {
    if (working) return;
    working = true;
    const { signal } = abort;
    while (!signal.aborted) {
      const next = waiting.shift();
      if (!next) break;
      const { key, file } = next;
      try {
        const stage = await run(file, (stage, fraction) => change(key, { stage, fraction }), signal);
        change(key, { stage, fraction: 1 });
      } catch (error) {
        change(key, { stage: "error", error: error instanceof Error ? error.message : "failed" });
      }
    }
    working = false;
  }

  return {
    items: () => items,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    add(files: Iterable<File>) {
      // After a stop, start afresh.
      if (abort.signal.aborted && !working) abort = new AbortController();
      const added = Array.from(files, (file) => ({ key: nextKey++, file }));
      waiting.push(...added);
      publish([
        ...items,
        ...added.map(({ key, file }) => ({
          key,
          name: file.name,
          stage: "waiting" as const,
          fraction: 0,
        })),
      ]);
      void work();
    },
    clearFinished: () => publish(items.filter((item) => !isFinished(item))),
    stop() {
      abort.abort();
      waiting = [];
    },
  };
}
