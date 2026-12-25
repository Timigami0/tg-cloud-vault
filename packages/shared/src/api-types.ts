import type { Category } from "./mime.js";
import type { Manifest } from "./chunking.js";

/** A stored file as the API returns it. `createdAt` is an ISO 8601 timestamp. */
export interface FileSummary {
  id: string;
  fileName: string;
  mimeType: string;
  category: Category;
  size: number;
  createdAt: string;
  /** Short-lived, so never store it. */
  thumbnailUrl: string | null;
}

export interface FileListResponse {
  files: FileSummary[];
  nextCursor: string | null;
}

/** `POST /files`: either an identical file already exists, or the chunks are to be uploaded. */
export type CreateFileResponse =
  | { duplicate: FileSummary }
  | { id: string; manifest: Manifest; chunkUploadUrls: string[] };

/** `POST /files/:id/download-link`. `path` is relative to the API's origin. */
export interface DownloadLinkResponse {
  path: string;
  size: number;
  chunks: { index: number; size: number }[];
}
