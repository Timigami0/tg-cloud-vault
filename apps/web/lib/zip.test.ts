import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { buildZip, MAX_ZIP_BYTES, uniqueNames, zipLimitError, type ZipApi } from "./zip";
import { summary } from "./test-files.test-helper";

function fakeApi(contents: Record<string, string | Response>, sizes: Record<string, number> = {}): ZipApi {
  return {
    downloadLink: async (id) => {
      const content = contents[id]!;
      const size = sizes[id] ?? (typeof content === "string" ? content.length : 1);
      return { path: `/${id}`, size, chunks: [] };
    },
    fetchContent: async (path) => {
      const content = contents[path.slice(1)]!;
      return typeof content === "string" ? new Response(content) : content;
    },
  };
}

const unzip = async (blob: Blob) =>
  Object.fromEntries(
    Object.entries(unzipSync(new Uint8Array(await blob.arrayBuffer()))).map(([name, data]) => [name, strFromU8(data)]),
  );

describe("uniqueNames", () => {
  it("numbers repeats, ignoring case, without colliding with real names", () => {
    expect(uniqueNames(["a.txt", "A.txt", "a.txt", "a (2).txt", "noext", "noext", ".env", ".env"])).toEqual([
      "a.txt", "A (2).txt", "a (3).txt", "a (2) (2).txt", "noext", "noext (2)", ".env", ".env (2)",
    ]);
  });
});

describe("zipLimitError", () => {
  it("allows up to 500 MB in total", () => {
    expect(MAX_ZIP_BYTES).toBe(500_000_000);
    expect(zipLimitError([summary({ size: MAX_ZIP_BYTES })])).toBeNull();
    expect(zipLimitError([summary({ size: MAX_ZIP_BYTES }), summary({ size: 1 })])).toMatch("500 MB");
  });
});

describe("buildZip", () => {
  const files = [summary({ id: "1", size: 5 }), summary({ id: "2", size: 3 })];

  it("stores every file under its own name", async () => {
    const progress: number[] = [];
    const blob = await buildZip(files, fakeApi({ 1: "hello", 2: "bye" }), {
      onProgress: (done) => progress.push(done),
    });
    expect(blob.type).toBe("application/zip");
    expect(await unzip(blob)).toEqual({ "a.txt": "hello", "a (2).txt": "bye" });
    expect(progress).toEqual([1, 2]);
  });

  it("fails rather than leave out a file that cannot be fetched", async () => {
    const api = fakeApi({ 1: "hello", 2: new Response("no", { status: 502 }) });
    await expect(buildZip(files, api)).rejects.toThrow("a.txt");
  });

  it("fails on a truncated or overlong file", async () => {
    await expect(buildZip(files, fakeApi({ 1: "hell", 2: "bye" }, { 1: 5 }))).rejects.toThrow("incomplete");
    await expect(buildZip(files, fakeApi({ 1: "hello", 2: "byebye" }, { 2: 3 }))).rejects.toThrow("incomplete");
  });

  it("fails when the connection breaks off", async () => {
    const broken = new Response(
      new ReadableStream({
        pull(controller) {
          controller.error(new TypeError("network error"));
        },
      }),
    );
    await expect(buildZip(files, fakeApi({ 1: broken, 2: "bye" }, { 1: 5 }))).rejects.toThrow("a.txt");
  });

  it("asks for nothing when the selection is too big", async () => {
    const api = fakeApi({});
    const link = vi.spyOn(api, "downloadLink");
    await expect(buildZip([summary({ size: MAX_ZIP_BYTES + 1 })], api)).rejects.toThrow("500 MB");
    expect(link).not.toHaveBeenCalled();
  });
});
