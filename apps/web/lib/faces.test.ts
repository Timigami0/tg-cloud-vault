import { describe, expect, it, vi } from "vitest";
import { createFaceDetector, detectionSize, toFaces, type Detection } from "./faces";

const descriptor = new Float32Array(128).fill(0.25);
const detection = (box: Detection["detection"]["box"], score = 0.9): Detection => ({
  detection: { box, score },
  descriptor,
});
const image = { width: 1600, height: 1200, originalWidth: 3200, originalHeight: 2400 };

describe("detectionSize", () => {
  it("fits within 1600 px and never enlarges", () => {
    expect(detectionSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(detectionSize(300, 200)).toEqual({ width: 300, height: 200 });
  });
});

describe("toFaces", () => {
  it("gives plain numbers, with boxes in the original image's pixels and inside it", () => {
    const faces = toFaces([detection({ x: -10, y: 5, width: 100, height: 2000 })], image);
    expect(faces).toEqual([
      { embedding: Array(128).fill(0.25), box: { x: 0, y: 10, width: 180, height: 2390 } },
    ]);
  });

  it("keeps the 50 surest and drops unusable ones", () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      detection({ x: i, y: 0, width: 1, height: 1 }, i / 100),
    );
    const faces = toFaces(many, image);
    expect(faces).toHaveLength(50);
    expect(faces[0]!.box.x).toBe(118);
    const broken = { ...many[0]!, descriptor: new Float32Array(128).fill(Number.NaN) };
    expect(toFaces([broken], image)).toEqual([]);
  });
});

describe("createFaceDetector", () => {
  const picture = new File(["x"], "a.jpg", { type: "image/jpeg" });
  const decode = async () => ({ ...image, input: {} as HTMLCanvasElement });
  const library = { detect: async () => [detection({ x: 1, y: 1, width: 2, height: 2 })] };

  it("loads the library on the first image only", async () => {
    const loadLibrary = vi.fn(async () => library);
    const detect = createFaceDetector({ loadLibrary, decode });
    expect(loadLibrary).not.toHaveBeenCalled();
    expect(await detect(picture)).toHaveLength(1);
    expect(await detect(picture)).toHaveLength(1);
    expect(loadLibrary).toHaveBeenCalledTimes(1);
  });

  it("tries to load again after a failed or hanging load", async () => {
    const loadLibrary = vi
      .fn(async () => library)
      .mockRejectedValueOnce(new Error("offline"))
      .mockReturnValueOnce(new Promise<typeof library>(() => {}));
    const detect = createFaceDetector({ loadLibrary, decode, loadMs: 20 });
    await expect(detect(picture)).rejects.toThrow("offline");
    await expect(detect(picture)).rejects.toThrow("timed out");
    expect(await detect(picture)).toHaveLength(1);
    expect(loadLibrary).toHaveBeenCalledTimes(3);
  });

  it("finds nothing in an image without a size", async () => {
    const loadLibrary = vi.fn(async () => library);
    const detect = createFaceDetector({ loadLibrary, decode: async () => null });
    expect(await detect(picture)).toEqual([]);
    expect(loadLibrary).not.toHaveBeenCalled();
  });
});
