import { describe, expect, it } from "vitest";
import { classifyMime } from "./index.js";

describe("classifyMime", () => {
  it("maps image and video MIME types", () => {
    expect(classifyMime("image/jpeg")).toBe("photos");
    expect(classifyMime("image/heic")).toBe("photos");
    expect(classifyMime("video/mp4")).toBe("videos");
  });

  it("treats svg as a plain file, even with an image extension", () => {
    expect(classifyMime("image/svg+xml")).toBe("files");
    expect(classifyMime("IMAGE/SVG+XML; charset=utf-8", "a.png")).toBe("files");
  });

  it("maps every archive type to zipped", () => {
    for (const sub of [
      "zip", "x-zip-compressed", "x-7z-compressed", "x-rar-compressed", "vnd.rar",
      "gzip", "x-gzip", "x-tar", "x-bzip2", "x-xz", "zstd",
    ]) {
      expect(classifyMime(`application/${sub}`), sub).toBe("zipped");
    }
  });

  it("ignores case and parameters", () => {
    expect(classifyMime("IMAGE/JPEG")).toBe("photos");
    expect(classifyMime(" Video/MP4 ; codecs=avc1")).toBe("videos");
    expect(classifyMime("Application/Zip;x=1")).toBe("zipped");
  });

  it("maps anything else to files without using the extension", () => {
    expect(classifyMime("application/pdf")).toBe("files");
    expect(classifyMime("text/plain", "photo.jpg")).toBe("files");
  });

  it("falls back to the extension for empty or octet-stream types", () => {
    const cases = {
      photos: "jpg jpeg png gif webp heic heif avif bmp tif tiff",
      videos: "mp4 mov mkv webm avi m4v",
      zipped: "zip 7z rar gz tgz tar bz2 xz zst",
    };
    for (const [category, extensions] of Object.entries(cases)) {
      for (const ext of extensions.split(" ")) {
        expect(classifyMime("", `a.${ext}`), ext).toBe(category);
        expect(classifyMime("Application/Octet-Stream; x=1", `a.${ext.toUpperCase()}`), ext).toBe(category);
      }
    }
  });

  it("returns files when the fallback finds no known extension", () => {
    expect(classifyMime("")).toBe("files");
    expect(classifyMime("application/octet-stream", "zip")).toBe("files");
    expect(classifyMime("", "a.svg")).toBe("files");
    expect(classifyMime("", "a.constructor")).toBe("files");
    expect(classifyMime("", "trailing.")).toBe("files");
  });
});
