/**
 * The bot token is part of every Telegram URL. So errors made here carry fixed text only: no
 * URL, no reply text and no `cause`.
 */
export class TelegramError extends Error {
  override name = "TelegramError";
}

export class TelegramRateLimitError extends TelegramError {
  override name = "TelegramRateLimitError";
  constructor(readonly retryAfter: number) {
    super(`Telegram rate limit, retry after ${retryAfter}s`);
  }
}

export interface Telegram {
  sendDocument(data: Uint8Array, fileName: string): Promise<{ messageId: number; fileId: string }>;
  /** The body of one stored document, as it arrives. */
  getFileStream(fileId: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>>;
}

const API = "https://api.telegram.org";
const UPLOAD_TIMEOUT_MS = 5 * 60_000;

// Telegram may file a document under its media type despite `disable_content_type_detection`.
const FILE_KINDS = ["document", "animation", "video", "audio", "sticker"] as const;

type Message = { message_id?: number } & Partial<
  Record<(typeof FILE_KINDS)[number], { file_id?: string }>
>;

interface Reply {
  ok?: boolean;
  result?: unknown;
  parameters?: { retry_after?: number };
}

export function createTelegram(
  { token, chatId }: { token: string; chatId: string },
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Telegram {
  async function request(what: string, url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch {
      throw new TelegramError(`Telegram ${what} request failed`);
    }
  }

  async function call(method: string, init: RequestInit): Promise<unknown> {
    const response = await request(method, `${API}/bot${token}/${method}`, init);
    const reply = (await response.json().catch(() => undefined)) as Reply | undefined;
    if (response.status === 429) {
      throw new TelegramRateLimitError(reply?.parameters?.retry_after ?? 30);
    }
    if (!response.ok || !reply?.ok) {
      throw new TelegramError(`Telegram ${method} failed with status ${response.status}`);
    }
    return reply.result;
  }

  return {
    async sendDocument(data, fileName) {
      const form = new FormData();
      form.set("chat_id", chatId);
      form.set("disable_content_type_detection", "true");
      form.set("document", new Blob([data as Uint8Array<ArrayBuffer>]), fileName);
      const message = (await call("sendDocument", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      })) as Message | undefined;
      const fileId = FILE_KINDS.map((kind) => message?.[kind]?.file_id).find(Boolean);
      if (!fileId || !message?.message_id) {
        throw new TelegramError("Telegram sendDocument returned no file");
      }
      return { messageId: message.message_id, fileId };
    },

    async getFileStream(fileId, signal) {
      const file = (await call("getFile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ file_id: fileId }),
        signal,
      })) as { file_path?: string } | undefined;
      if (!file?.file_path) throw new TelegramError("Telegram getFile returned no path");

      const response = await request("download", `${API}/file/bot${token}/${file.file_path}`, {
        signal,
      });
      if (response.ok && response.body) return response.body;
      await response.body?.cancel().catch(() => {});
      if (response.status === 429) {
        throw new TelegramRateLimitError(Number(response.headers.get("retry-after")) || 30);
      }
      throw new TelegramError(`Telegram download failed with status ${response.status}`);
    },
  };
}
