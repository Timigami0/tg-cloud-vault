import { isFaceInput, MAX_FACES_PER_FILE, type FaceInput } from "@tgcv/shared";
import { within } from "./timeout";

/** Large enough for faces in a group photo, small enough for a phone. */
const MAX_SIDE = 1600;
const LOAD_MS = 80_000;

export interface Detection {
  detection: { score: number; box: { x: number; y: number; width: number; height: number } };
  descriptor: Float32Array;
}

interface FaceLibrary {
  detect(input: HTMLCanvasElement): Promise<Detection[]>;
}

export interface Picture {
  input: HTMLCanvasElement;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}

export function detectionSize(width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Boxes go back to the original image's pixels, clipped to the image. */
export function toFaces(found: Detection[], picture: Omit<Picture, "input">): FaceInput[] {
  const { width, height, originalWidth, originalHeight } = picture;
  const sx = originalWidth / width;
  const sy = originalHeight / height;
  return [...found]
    .sort((a, b) => b.detection.score - a.detection.score)
    .map(({ detection: { box }, descriptor }) => {
      const x = Math.max(0, box.x * sx);
      const y = Math.max(0, box.y * sy);
      return {
        embedding: Array.from(descriptor),
        box: {
          x,
          y,
          width: Math.max(0, Math.min(originalWidth, (box.x + box.width) * sx) - x),
          height: Math.max(0, Math.min(originalHeight, (box.y + box.height) * sy) - y),
        },
      };
    })
    .filter(isFaceInput)
    .slice(0, MAX_FACES_PER_FILE);
}

/** face-api and its models are large, so they are fetched only once an image is uploaded. */
async function loadFaceApi(): Promise<FaceLibrary> {
  const faceapi = await import("@vladmandic/face-api");
  const { ssdMobilenetv1, faceLandmark68Net, faceRecognitionNet } = faceapi.nets;
  await Promise.all(
    [ssdMobilenetv1, faceLandmark68Net, faceRecognitionNet].map((net) => net.loadFromUri("/models")),
  );
  return {
    detect: async (input) => await faceapi.detectAllFaces(input).withFaceLandmarks().withFaceDescriptors(),
  };
}

async function decodePicture(file: File): Promise<Picture | null> {
  const image = await createImageBitmap(file);
  try {
    if (!image.width || !image.height) return null;
    const { width, height } = detectionSize(image.width, image.height);
    const input = document.createElement("canvas");
    input.width = width;
    input.height = height;
    const context = input.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    return { input, width, height, originalWidth: image.width, originalHeight: image.height };
  } finally {
    image.close();
  }
}

export function createFaceDetector({
  loadLibrary = loadFaceApi,
  decode = decodePicture,
  loadMs = LOAD_MS,
} = {}) {
  let library: Promise<FaceLibrary> | null = null;
  return async (file: File): Promise<FaceInput[]> => {
    const picture = await decode(file);
    if (!picture) return [];
    // A load that fails or hangs is forgotten, so the next image tries again.
    library ??= within(loadLibrary(), loadMs, "loading face models").catch((error: unknown) => {
      library = null;
      throw error;
    });
    return toFaces(await (await library).detect(picture.input), picture);
  };
}

export const detectFaces = createFaceDetector();
