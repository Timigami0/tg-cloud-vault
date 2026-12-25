import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { hashBlob, uploadFile, type UploadApi } from "./upload";
import { summary } from "./test-files.test-helper";

const file = (content: string, name = "a.jpg", type = "image/jpeg") => new File([content], name, { type });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** Plans 4-byte chunks, so chunking can be seen with little data. */
function fakeApi(over: Partial<UploadApi> = {}) {
  const log: string[] = [];
  const chunks: string[] = [];
  const api: UploadApi = {
    createFile: async (input) => {
      log.push(`create ${input.fileName} ${input.size}`);
      const count = Math.ceil(input.size / 4);
      return {
        id: "new",
        manifest: {
          version: 1, fileName: input.fileName, mimeType: input.mimeType, category: "photos",
          size: input.size, chunkSize: 4, chunkCount: count,
          chunks: Array.from({ length: count }, (_, index) => ({
            index, offset: index * 4, size: Math.min(4, input.size - index * 4),
          })),
        },
        chunkUploadUrls: Array.from({ length: count }, (_, index) => `/chunk/${index}`),
      };
    },
    putChunk: async (path, body) => {
      log.push(path);
      chunks.push(await body.text());
    },
    thumbnailUpload: async (id, body) => {
      log.push(`presign ${body.contentType} ${body.width}x${body.height} ${body.size}`);
      return { uploadUrl: "https://r2.example.test/k" };
    },
    putThumbnail: async () => void log.push("put thumbnail"),
    thumbnailConfirm: async (id, body) => void log.push(`confirm ${body.contentType}`),
    saveFaces: async (id, faces) => void log.push(`faces ${id} ${faces.length}`),
    ...over,
  };
  return { api, log, chunks };
}

const thumbnail = { blob: new Blob(["th"]), contentType: "image/jpeg" as const, width: 40, height: 30 };
const deps = (api: UploadApi) => ({
  api,
  makeThumbnail: vi.fn(async () => thumbnail),
  sleep: vi.fn<(ms: number) => Promise<void>>(async () => {}),
});

describe("hashBlob", () => {
  it("hashes slice by slice and never reads the whole blob", async () => {
    const blob = new Blob(["abcdefghij"]);
    const whole = vi.spyOn(blob, "arrayBuffer");
    const slice = vi.spyOn(blob, "slice");
    expect(await hashBlob(blob, { sliceSize: 3 })).toBe(sha("abcdefghij"));
    expect(slice.mock.calls).toEqual([[0, 3], [3, 6], [6, 9], [9, 12]]);
    expect(whole).not.toHaveBeenCalled();
  });
});

describe("uploadFile", () => {
  it("creates, uploads each chunk in order, then stores the thumbnail", async () => {
    const { api, log, chunks } = fakeApi();
    const progress: number[] = [];
    const result = await uploadFile(file("abcdefghij"), {
      ...deps(api),
      onProgress: (_stage, fraction) => progress.push(fraction),
    });
    expect(result).toBe("done");
    expect(chunks).toEqual(["abcd", "efgh", "ij"]);
    expect(log).toEqual([
      "create a.jpg 10", "/chunk/0", "/chunk/1", "/chunk/2",
      "presign image/jpeg 40x30 2", "put thumbnail", "confirm image/jpeg",
    ]);
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it("sends the SHA-256 and uploads nothing for a duplicate", async () => {
    const createFile = vi.fn(async () => ({ duplicate: summary() }));
    const { api, log } = fakeApi({ createFile });
    const options = deps(api);
    expect(await uploadFile(file("abc"), options)).toBe("duplicate");
    expect(createFile).toHaveBeenCalledWith({
      fileName: "a.jpg", mimeType: "image/jpeg", size: 3, sha256: sha("abc"),
    });
    expect(log).toEqual([]);
    expect(options.makeThumbnail).not.toHaveBeenCalled();
  });

  it("rejects an empty or oversized file before doing anything", async () => {
    const { api, log } = fakeApi();
    await expect(uploadFile(file(""), deps(api))).rejects.toThrow("empty");
    const huge = file("x");
    Object.defineProperty(huge, "size", { value: 2_000_000_001 });
    await expect(uploadFile(huge, deps(api))).rejects.toThrow("2 GB");
    expect(log).toEqual([]);
  });

  it("retries network errors, 503 and 408, waiting as Retry-After says", async () => {
    const failures = [new TypeError("Failed to fetch"), new ApiError(503, "busy", 7), new ApiError(408, "stalled")];
    const putChunk = vi.fn(async () => {
      const failure = failures.shift();
      if (failure) throw failure;
    });
    const options = deps(fakeApi({ putChunk }).api);
    expect(await uploadFile(file("abc"), options)).toBe("done");
    expect(putChunk).toHaveBeenCalledTimes(4);
    expect(options.sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 7000, 4000]);
  });

  it("gives up after a few retries", async () => {
    const putChunk = vi.fn(async () => {
      throw new ApiError(503, "busy");
    });
    await expect(uploadFile(file("abc"), deps(fakeApi({ putChunk }).api))).rejects.toThrow("busy");
    expect(putChunk).toHaveBeenCalledTimes(5);
  });

  it("does not retry other errors", async () => {
    const putChunk = vi.fn(async () => {
      throw new ApiError(403, "link invalid or expired");
    });
    await expect(uploadFile(file("abc"), deps(fakeApi({ putChunk }).api))).rejects.toThrow("expired");
    expect(putChunk).toHaveBeenCalledTimes(1);
  });

  it("stops when aborted", async () => {
    const abort = new AbortController();
    const putChunk = vi.fn(async () => abort.abort());
    const { api } = fakeApi({ putChunk });
    await expect(uploadFile(file("abcdefgh"), { ...deps(api), signal: abort.signal })).rejects.toThrow();
    expect(putChunk).toHaveBeenCalledTimes(1);
  });

  it("succeeds when there is no thumbnail or it fails at any step", async () => {
    const fail = async () => {
      throw new Error("nope");
    };
    for (const over of [{ thumbnailUpload: fail }, { putThumbnail: fail }, { thumbnailConfirm: fail }]) {
      expect(await uploadFile(file("abc"), deps(fakeApi(over).api))).toBe("done");
    }
    const { api, log } = fakeApi();
    for (const makeThumbnail of [fail, async () => null]) {
      expect(await uploadFile(file("abc"), { api, makeThumbnail })).toBe("done");
    }
    expect(log.filter((line) => line.startsWith("presign"))).toEqual([]);
  });

  const hang = () => new Promise<never>(() => {});
  const short = { decodeMs: 20, storeMs: 20 };

  it("gives up on a thumbnail decode that hangs", async () => {
    const { api, log } = fakeApi();
    const result = await uploadFile(file("abc"), { api, makeThumbnail: hang, timeouts: short });
    expect(result).toBe("done");
    expect(log.filter((line) => line.startsWith("presign"))).toEqual([]);
  });

  it("gives up on a thumbnail PUT that hangs, and aborts it", async () => {
    let signal: AbortSignal | undefined;
    const putThumbnail = (_url: string, _body: Blob, given?: AbortSignal) => {
      signal = given;
      return hang();
    };
    const { api, log } = fakeApi({ putThumbnail });
    expect(await uploadFile(file("abc"), { ...deps(api), timeouts: short })).toBe("done");
    expect(signal?.aborted).toBe(true);
    expect(log.filter((line) => line.startsWith("confirm"))).toEqual([]);
  });

  it("stops waiting for a thumbnail when aborted", async () => {
    const abort = new AbortController();
    const makeThumbnail = () => {
      abort.abort();
      return hang();
    };
    const { api } = fakeApi();
    expect(await uploadFile(file("abc"), { api, makeThumbnail, signal: abort.signal })).toBe("done");
  });

  const found = { embedding: [1], box: { x: 0, y: 0, width: 1, height: 1 } };
  const detectFaces = vi.fn(async () => [found]);

  it("saves the faces of an image after storing it", async () => {
    const { api, log } = fakeApi();
    const stages: string[] = [];
    const result = await uploadFile(file("abc"), {
      ...deps(api), detectFaces, onProgress: (stage) => stages.push(stage),
    });
    expect(result).toBe("done");
    expect(log.at(-1)).toBe("faces new 1");
    expect(stages.at(-1)).toBe("faces");
  });

  it("looks for faces only in images, and saves nothing when there are none", async () => {
    const { api, log } = fakeApi();
    const video = { ...api, createFile: async (input: Parameters<UploadApi["createFile"]>[0]) => {
      const created = await api.createFile(input);
      if ("manifest" in created) created.manifest.category = "videos";
      return created;
    } };
    const detect = vi.fn(async () => [found]);
    await uploadFile(file("abc"), { ...deps(video), detectFaces: detect });
    expect(detect).not.toHaveBeenCalled();
    await uploadFile(file("abc"), { ...deps(api), detectFaces: async () => [] });
    expect(log.filter((line) => line.startsWith("faces"))).toEqual([]);
  });

  it("still succeeds when face detection or saving fails or hangs", async () => {
    const fail = async () => {
      throw new Error("nope");
    };
    const timeouts = { ...short, facesMs: 20 };
    for (const [detect, over] of [
      [fail, {}], [hang, {}], [detectFaces, { saveFaces: fail }], [detectFaces, { saveFaces: hang }],
    ] as const) {
      const options = { ...deps(fakeApi(over).api), detectFaces: detect, timeouts };
      expect(await uploadFile(file("abc"), options)).toBe("done");
    }
  });
});
