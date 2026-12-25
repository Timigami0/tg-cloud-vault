import { describe, expect, it } from "vitest";
import {
  CHUNK_SIZE_BYTES, MAX_FILE_SIZE_BYTES, buildManifest, chunkFileName, planChunks, validateManifest,
} from "./index.js";

describe("planChunks", () => {
  it("uses a 20,000,000 byte default", () => {
    expect(CHUNK_SIZE_BYTES).toBe(20_000_000);
  });

  it("keeps exactly 20,000,000 bytes in one chunk", () => {
    expect(planChunks(20_000_000)).toEqual([{ index: 0, offset: 0, size: 20_000_000 }]);
  });

  it("splits 20,000,001 bytes into two chunks", () => {
    expect(planChunks(20_000_001)).toEqual([
      { index: 0, offset: 0, size: 20_000_000 },
      { index: 1, offset: 20_000_000, size: 1 },
    ]);
  });

  it("accepts a custom chunk size", () => {
    expect(planChunks(10, 5)).toEqual([
      { index: 0, offset: 0, size: 5 },
      { index: 1, offset: 5, size: 5 },
    ]);
  });

  it("rejects zero, negative, non-integer and unsafe values", () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => planChunks(bad), `size ${bad}`).toThrow(RangeError);
      expect(() => planChunks(10, bad), `chunkSize ${bad}`).toThrow(RangeError);
    }
  });
});

describe("chunkFileName", () => {
  it("keeps the name for a single chunk", () => {
    expect(chunkFileName("a.zip", 0, 1)).toBe("a.zip");
  });

  it("numbers parts from 001", () => {
    expect(chunkFileName("a.zip", 0, 3)).toBe("a.zip.part001of003");
    expect(chunkFileName("a.zip", 2, 3)).toBe("a.zip.part003of003");
  });

  it("widens the padding past 999 parts", () => {
    expect(chunkFileName("a", 0, 1000)).toBe("a.part0001of1000");
  });
});

const file = { fileName: "clip.mp4", mimeType: "video/mp4", size: 20_000_001 };

describe("buildManifest", () => {
  it("describes the file and its chunks", () => {
    expect(buildManifest(file)).toEqual({
      version: 1,
      ...file,
      category: "videos",
      chunkSize: 20_000_000,
      chunkCount: 2,
      chunks: planChunks(file.size),
    });
  });

  it("rejects an empty file", () => {
    expect(() => buildManifest({ ...file, size: 0 })).toThrow(RangeError);
  });
});

describe("validateManifest", () => {
  const good = buildManifest(file);
  const [first, second] = good.chunks;

  it("accepts a built manifest after a JSON round trip", () => {
    expect(validateManifest(JSON.parse(JSON.stringify(good)))).toEqual({ ok: true, manifest: good });
  });

  it("drops unknown properties", () => {
    const result = validateManifest({
      ...good,
      extra: 1,
      chunks: good.chunks.map((c) => ({ ...c, extra: 1 })),
    });
    expect(result).toEqual({ ok: true, manifest: good });
  });

  const bad: Record<string, unknown> = {
    "null": null,
    "a string": "manifest",
    "an array": [],
    "wrong version": { ...good, version: 2 },
    "fileName not a string": { ...good, fileName: 1 },
    "mimeType not a string": { ...good, mimeType: null },
    "size as a string": { ...good, size: "20000001" },
    "zero size": { ...good, size: 0 },
    "non-integer chunkSize": { ...good, chunkSize: 1.5 },
    "wrong category": { ...good, category: "photos" },
    "wrong chunkCount": { ...good, chunkCount: 3 },
    "chunks not an array": { ...good, chunks: {} },
    "missing chunk": { ...good, chunks: [first] },
    "sparse chunks": { ...good, chunks: new Array(2) },
    "null chunk": { ...good, chunks: [first, null] },
    "reordered chunks": { ...good, chunks: [second, first] },
    "gap in indexes": { ...good, chunks: [first, { ...second, index: 2 }] },
    "wrong offset": { ...good, chunks: [first, { ...second, offset: 1 }] },
    "wrong chunk size": { ...good, chunks: [first, { ...second, size: 2 }] },
    "size not matching chunks": { ...good, size: 20_000_002 },
    "huge chunk count": { ...good, size: Number.MAX_SAFE_INTEGER, chunkSize: 1 },
    "extra trailing chunk": {
      ...good,
      chunkCount: 3,
      chunks: [...good.chunks, { index: 2, offset: 40_000_000, size: 1 }],
    },
    "extra trailing chunk with the right chunkCount": {
      ...good,
      chunks: [...good.chunks, { index: 2, offset: 40_000_000, size: 1 }],
    },
    "chunkSize above the upload limit": {
      ...good,
      chunkSize: 20_000_001,
      chunkCount: 1,
      chunks: planChunks(file.size, 20_000_001),
    },
  };

  for (const [name, input] of Object.entries(bad)) {
    it(`rejects ${name}`, () => {
      expect(validateManifest(input)).toEqual({ ok: false, error: expect.any(String) });
    });
  }
});

describe("MAX_FILE_SIZE_BYTES", () => {
  it("is 2,000,000,000", () => {
    expect(MAX_FILE_SIZE_BYTES).toBe(2_000_000_000);
  });
});
