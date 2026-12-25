import type {
  Category, CreateFileResponse, DownloadLinkResponse, FaceInput, FileListResponse,
  PersonListResponse,
} from "@tgcv/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Seconds, from the Retry-After header. */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ThumbnailType = "image/webp" | "image/jpeg";

export interface NewFile {
  fileName: string;
  mimeType: string;
  size: number;
  sha256: string;
}

export interface ThumbnailSize {
  width: number;
  height: number;
  contentType: ThumbnailType;
}

interface Options {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  apiBase: string;
  /** Called when the session is missing or has ended. */
  onUnauthorized: () => void;
}

async function errorFrom(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  const message =
    typeof body?.error === "string" ? body.error : `request failed (${response.status})`;
  const wait = Number(response.headers.get("retry-after") ?? NaN);
  return new ApiError(response.status, message, Number.isFinite(wait) ? wait : undefined);
}

export function createApi({ fetch, apiBase, onUnauthorized }: Options) {
  async function send(url: string, init: RequestInit): Promise<Response> {
    const response = await fetch(url, init);
    if (!response.ok) throw await errorFrom(response);
    return response;
  }

  /** Through the Next.js rewrite, with the session cookie. */
  async function withCookie(method: string, path: string, body?: unknown): Promise<Response> {
    try {
      return await send(`/api${path}`, {
        method,
        credentials: "same-origin",
        ...(body !== undefined && {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
    } catch (error) {
      // On sign-in, 401 means a wrong passcode rather than an ended session.
      if (error instanceof ApiError && error.status === 401 && path !== "/auth/login") {
        onUnauthorized();
      }
      throw error;
    }
  }

  const reply = async <T>(method: string, path: string, body?: unknown) =>
    (await (await withCookie(method, path, body)).json()) as T;
  const nothing = async (method: string, path: string, body?: unknown) => {
    await withCookie(method, path, body);
  };

  return {
    session: () => nothing("GET", "/auth/session"),
    login: (passcode: string) => nothing("POST", "/auth/login", { passcode }),
    logout: () => nothing("POST", "/auth/logout"),

    list: (category: Category, cursor?: string) =>
      reply<FileListResponse>(
        "GET",
        `/files?${new URLSearchParams({ category, ...(cursor && { cursor }) })}`,
      ),
    createFile: (file: NewFile) => reply<CreateFileResponse>("POST", "/files", file),
    deleteFile: (id: string) => nothing("DELETE", `/files/${id}`),
    downloadLink: (id: string) => reply<DownloadLinkResponse>("POST", `/files/${id}/download-link`),
    thumbnailUpload: (id: string, body: ThumbnailSize & { size: number }) =>
      reply<{ uploadUrl: string }>("POST", `/files/${id}/thumbnail`, body),
    thumbnailConfirm: (id: string, body: ThumbnailSize) =>
      nothing("POST", `/files/${id}/thumbnail/confirm`, body),

    saveFaces: (id: string, faces: FaceInput[]) =>
      nothing("POST", `/files/${id}/faces`, { faces }),
    people: () => reply<PersonListResponse>("GET", "/people"),
    personFiles: (id: string, cursor?: string) =>
      reply<FileListResponse>(
        "GET",
        `/people/${id}/files${cursor ? `?${new URLSearchParams({ cursor })}` : ""}`,
      ),
    renamePerson: (id: string, name: string | null) => nothing("PATCH", `/people/${id}`, { name }),
    mergePeople: (id: string, sourceId: string) =>
      nothing("POST", `/people/${id}/merge`, { sourceId }),

    /** A signed path on the API's own origin: the signature replaces the cookie. */
    signedUrl: (path: string) => `${apiBase}${path}`,
    async putChunk(path: string, body: Blob, signal?: AbortSignal) {
      await send(`${apiBase}${path}`, { method: "PUT", credentials: "omit", body, signal });
    },
    fetchContent: (path: string, signal?: AbortSignal) =>
      send(`${apiBase}${path}`, { method: "GET", credentials: "omit", signal }),
    async putThumbnail(url: string, body: Blob, signal?: AbortSignal) {
      await send(url, {
        method: "PUT",
        credentials: "omit",
        headers: { "content-type": body.type },
        body,
        signal,
      });
    },
  };
}

export type Api = ReturnType<typeof createApi>;
