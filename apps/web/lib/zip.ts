import type { FileSummary } from "@tgcv/shared";
import { Zip, ZipPassThrough } from "fflate";
import type { Api } from "./api";

export type ZipApi = Pick<Api, "downloadLink" | "fetchContent">;

/** The archive is built in the browser's memory. */
export const MAX_ZIP_BYTES = 500_000_000;

export function zipLimitError(files: Pick<FileSummary, "size">[]): string | null {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return total > MAX_ZIP_BYTES
    ? "A ZIP can hold up to 500 MB. Select fewer files, or download the large ones one by one."
    : null;
}

export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf(".");
    const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${extension}`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** Feeds one file into the archive, and fails unless every byte of it arrived. */
async function addFile(
  api: ZipApi,
  file: FileSummary,
  entry: ZipPassThrough,
  signal?: AbortSignal,
) {
  const link = await api.downloadLink(file.id);
  const { body } = await api.fetchContent(link.path, signal);
  const reader = body!.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > link.size) break;
    entry.push(value);
  }
  if (received !== link.size) {
    await reader.cancel().catch(() => {});
    throw new Error("the download was incomplete");
  }
  entry.push(new Uint8Array(0), true);
}

/** Stored without compression. Either every file is in the archive, or this rejects. */
export async function buildZip(
  files: FileSummary[],
  api: ZipApi,
  options: { onProgress?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<Blob> {
  const tooBig = zipLimitError(files);
  if (tooBig) throw new Error(tooBig);

  const parts: BlobPart[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, data) => {
    if (error) failure = error;
    else parts.push(data as Uint8Array<ArrayBuffer>);
  });
  const names = uniqueNames(files.map((file) => file.fileName));

  for (const [index, file] of files.entries()) {
    const entry = new ZipPassThrough(names[index]!);
    zip.add(entry);
    try {
      await addFile(api, file, entry, options.signal);
    } catch (error) {
      zip.terminate();
      const reason = error instanceof Error ? error.message : "failed";
      throw new Error(`Could not add ${file.fileName}: ${reason}. No ZIP was made.`, { cause: error });
    }
    options.onProgress?.(index + 1);
  }
  zip.end();
  if (failure) throw failure;
  return new Blob(parts, { type: "application/zip" });
}
