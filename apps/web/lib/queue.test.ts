import { describe, expect, it } from "vitest";
import { createUploadQueue } from "./queue";

const until = async (done: () => boolean) => {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 1));
};

describe("createUploadQueue", () => {
  it("uploads one file at a time and keeps going after a failure", async () => {
    let running = 0;
    let most = 0;
    const order: string[] = [];
    const queue = createUploadQueue(async (file, onProgress) => {
      most = Math.max(most, ++running);
      order.push(file.name);
      onProgress("uploading", 0.5);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
      if (file.name === "bad") throw new Error("wrong chunk size");
      return file.name === "dup" ? "duplicate" : "done";
    });
    let changes = 0;
    queue.subscribe(() => changes++);
    queue.add([new File(["1"], "one"), new File(["1"], "bad")]);
    queue.add([new File(["1"], "dup")]);
    await until(() => queue.items().every((item) => ["done", "error", "duplicate"].includes(item.stage)));
    expect(order).toEqual(["one", "bad", "dup"]);
    expect(most).toBe(1);
    expect(queue.items().map(({ name, stage, error }) => [name, stage, error])).toEqual([
      ["one", "done", undefined],
      ["bad", "error", "wrong chunk size"],
      ["dup", "duplicate", undefined],
    ]);
    expect(changes).toBeGreaterThan(3);

    queue.clearFinished();
    expect(queue.items()).toEqual([]);
  });

  it("returns the same snapshot until something changes", () => {
    const queue = createUploadQueue(async () => "done");
    expect(queue.items()).toBe(queue.items());
  });

  it("starts nothing more once stopped", async () => {
    const started: string[] = [];
    let signal!: AbortSignal;
    const queue = createUploadQueue(async (file, _progress, abort) => {
      started.push(file.name);
      signal = abort;
      await new Promise((resolve) => setTimeout(resolve, 2));
      return "done";
    });
    queue.add([new File(["1"], "one"), new File(["1"], "two")]);
    queue.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(started).toEqual(["one"]);
    expect(signal.aborted).toBe(true);
  });
});
