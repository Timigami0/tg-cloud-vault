export type Category = "photos" | "videos" | "zipped" | "files";

const ZIPPED_TYPES = new Set(
  [
    "zip",
    "x-zip-compressed",
    "x-7z-compressed",
    "x-rar-compressed",
    "vnd.rar",
    "gzip",
    "x-gzip",
    "x-tar",
    "x-bzip2",
    "x-xz",
    "zstd",
  ].map((subtype) => `application/${subtype}`),
);

const EXTENSIONS = new Map<string, Category>();
for (const [category, list] of [
  ["photos", "jpg jpeg png gif webp heic heif avif bmp tif tiff"],
  ["videos", "mp4 mov mkv webm avi m4v"],
  ["zipped", "zip 7z rar gz tgz tar bz2 xz zst"],
] as const) {
  for (const extension of list.split(" ")) EXTENSIONS.set(extension, category);
}

/** The file name is only consulted when the MIME type is empty or generic. */
export function classifyMime(mimeType: string, fileName = ""): Category {
  const type = (mimeType.split(";")[0] ?? "").trim().toLowerCase();

  if (type === "" || type === "application/octet-stream") {
    const dot = fileName.lastIndexOf(".");
    const extension = dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
    return EXTENSIONS.get(extension) ?? "files";
  }

  // SVG can carry script, so it is never treated as a photo.
  if (type === "image/svg+xml") return "files";
  if (type.startsWith("image/")) return "photos";
  if (type.startsWith("video/")) return "videos";
  return ZIPPED_TYPES.has(type) ? "zipped" : "files";
}
