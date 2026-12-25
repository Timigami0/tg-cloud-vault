import type { FileSummary } from "@tgcv/shared";

export function mergePage(existing: FileSummary[], page: FileSummary[]): FileSummary[] {
  const known = new Set(existing.map((file) => file.id));
  return [...existing, ...page.filter((file) => !known.has(file.id))];
}

export interface FileListState {
  files: FileSummary[];
  cursor: string | null;
}

/**
 * The first page fetched again, without losing what "load more" brought: known files older than
 * the newest page stay, with their cursor.
 */
export function refreshList(
  known: FileListState,
  page: { files: FileSummary[]; nextCursor: string | null },
): FileListState {
  const fresh = { files: page.files, cursor: page.nextCursor };
  if (page.nextCursor === null) return fresh;
  const inPage = new Set(page.files.map((file) => file.id));
  // Where the page's oldest already-known file sat. Without one, there may be a gap.
  const anchor = known.files.reduce((last, file, at) => (inPage.has(file.id) ? at : last), -1);
  if (anchor < 0) return fresh;
  const older = known.files.slice(anchor + 1);
  return older.length
    ? { files: [...page.files, ...older], cursor: known.cursor }
    : fresh;
}
