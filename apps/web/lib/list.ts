import type { FileSummary } from "@tgcv/shared";

export function mergePage(existing: FileSummary[], page: FileSummary[]): FileSummary[] {
  const known = new Set(existing.map((file) => file.id));
  return [...existing, ...page.filter((file) => !known.has(file.id))];
}
