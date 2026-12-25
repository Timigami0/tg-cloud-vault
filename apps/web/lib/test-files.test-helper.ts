import type { FileSummary } from "@tgcv/shared";

export const summary = (over: Partial<FileSummary> = {}): FileSummary => ({
  id: "id-1",
  fileName: "a.txt",
  mimeType: "text/plain",
  category: "files",
  size: 3,
  createdAt: "2026-01-02T03:04:05.000Z",
  thumbnailUrl: null,
  ...over,
});

export const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** A fetch that records each call and answers from the handler. */
export function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fetch, calls };
}
