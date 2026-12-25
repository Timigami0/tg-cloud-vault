import { describe, expect, it, vi } from "vitest";
import { encodeThumbnail, makeThumbnail, thumbnailSize } from "./thumbnail";

/** `toBlob` answers with whatever type the browser can really encode. */
function canvas(supported: (asked: string) => string, size = (quality: number) => 1000 * quality) {
  return {
    toBlob: vi.fn((callback: (blob: Blob | null) => void, type?: string, quality?: unknown) =>
      callback(new Blob([new Uint8Array(size(quality as number))], { type: supported(type!) })),
    ),
  };
}

describe("thumbnailSize", () => {
  it("fits within 400 px, keeps the shape and never enlarges", () => {
    expect(thumbnailSize(4000, 3000)).toEqual({ width: 400, height: 300 });
    expect(thumbnailSize(1000, 2000)).toEqual({ width: 200, height: 400 });
    expect(thumbnailSize(120, 80)).toEqual({ width: 120, height: 80 });
    expect(thumbnailSize(10_000, 3)).toEqual({ width: 400, height: 1 });
  });
});

describe("encodeThumbnail", () => {
  it("makes WebP where the browser can", async () => {
    const result = await encodeThumbnail(canvas((asked) => asked));
    expect(result?.contentType).toBe("image/webp");
    expect(result?.blob.type).toBe("image/webp");
  });

  it("falls back to JPEG when WebP silently comes out as PNG", async () => {
    const safari = canvas((asked) => (asked === "image/webp" ? "image/png" : asked));
    const result = await encodeThumbnail(safari);
    expect(result?.contentType).toBe("image/jpeg");
    expect(result?.blob.type).toBe("image/jpeg");
  });

  it("lowers the quality until it fits 200 kB, or gives up", async () => {
    const big = canvas((asked) => asked, (quality) => (quality > 0.5 ? 300_000 : 100_000));
    expect((await encodeThumbnail(big))?.blob.size).toBe(100_000);
    expect(await encodeThumbnail(canvas((asked) => asked, () => 200_001))).toBeNull();
    expect(await encodeThumbnail(canvas(() => "image/png"))).toBeNull();
  });
});

describe("makeThumbnail", () => {
  it("makes none for a file that is not a photo or video", async () => {
    expect(await makeThumbnail(new File(["x"], "a.pdf", { type: "application/pdf" }))).toBeNull();
    expect(await makeThumbnail(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }))).toBeNull();
  });
});
