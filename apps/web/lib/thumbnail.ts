import { classifyMime } from "@tgcv/shared";
import type { ThumbnailType } from "./api";

export interface Thumbnail {
  blob: Blob;
  contentType: ThumbnailType;
  width: number;
  height: number;
}

const MAX_SIDE = 400;
/** The API refuses anything larger. */
const MAX_BYTES = 200_000;
const TIMEOUT_MS = 20_000;

export function thumbnailSize(width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

type Encoder = Pick<HTMLCanvasElement, "toBlob">;

/**
 * WebP, or JPEG where the browser cannot encode WebP: Safari's `toBlob` then returns a PNG
 * without complaint, so the result's type is what counts.
 */
export async function encodeThumbnail(
  canvas: Encoder,
): Promise<{ blob: Blob; contentType: ThumbnailType } | null> {
  for (const contentType of ["image/webp", "image/jpeg"] as const) {
    for (const quality of [0.8, 0.6, 0.4]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, contentType, quality),
      );
      if (blob?.type !== contentType) break;
      if (blob.size <= MAX_BYTES) return { blob, contentType };
    }
  }
  return null;
}

async function draw(source: CanvasImageSource, sourceWidth: number, sourceHeight: number) {
  if (!sourceWidth || !sourceHeight) return null;
  const { width, height } = thumbnailSize(sourceWidth, sourceHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  // JPEG has no transparency, which would otherwise turn black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  const encoded = await encodeThumbnail(canvas);
  return encoded && { ...encoded, width, height };
}

async function fromImage(file: File) {
  const image = await createImageBitmap(file);
  try {
    return await draw(image, image.width, image.height);
  } finally {
    image.close();
  }
}

const next = (video: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("video timed out")), TIMEOUT_MS);
    video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
    video.addEventListener("error", () => (clearTimeout(timer), reject(new Error("cannot decode"))), {
      once: true,
    });
  });

/** A frame from about one second in. The object URL streams the file rather than reading it all. */
async function fromVideo(file: File) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const loaded = next(video, "loadeddata");
    video.src = url;
    await loaded;
    const seeked = next(video, "seeked");
    video.currentTime = Math.min(1, (video.duration || 0) / 2);
    await seeked;
    return await draw(video, video.videoWidth, video.videoHeight);
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Null for other files. Rejects if the browser cannot decode the file, as with HEIC in most. */
export async function makeThumbnail(file: File): Promise<Thumbnail | null> {
  const category = classifyMime(file.type, file.name);
  if (category === "photos") return fromImage(file);
  if (category === "videos") return fromVideo(file);
  return null;
}
