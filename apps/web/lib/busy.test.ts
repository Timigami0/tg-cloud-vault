import { describe, expect, it, vi } from "vitest";
import { createBusy } from "./busy";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

describe("createBusy", () => {
  it("refuses a second action while one runs, and leaves the first one's label alone", async () => {
    const labels: (string | null)[] = [];
    const busy = createBusy((label) => labels.push(label));
    const zip = deferred();
    const first = busy.run("Zipping…", async (progress) => {
      progress("Zipping 1 of 2…");
      await zip.promise;
    });
    const remove = vi.fn(async () => {});
    expect(await busy.run("Deleting…", remove)).toBe(false);
    expect(remove).not.toHaveBeenCalled();
    expect(labels).toEqual(["Zipping…", "Zipping 1 of 2…"]);
    zip.resolve();
    expect(await first).toBe(true);
    expect(labels.at(-1)).toBeNull();
    expect(await busy.run("Deleting…", remove)).toBe(true);
  });

  it("is free again after a failure, which it passes on", async () => {
    const onChange = vi.fn();
    const busy = createBusy(onChange);
    await expect(busy.run("x", async () => Promise.reject(new Error("nope")))).rejects.toThrow("nope");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(await busy.run("y", async () => {})).toBe(true);
  });
});
