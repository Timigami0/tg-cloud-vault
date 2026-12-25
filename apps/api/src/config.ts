import { z } from "zod";

export interface Config {
  telegramBotToken: string;
  telegramChatId: string;
  databaseUrl: string;
  r2: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string };
  appPasscode: string;
  sessionSecret: string;
  webOrigin: string;
}

const required = z.string().min(1);

/** `https://host[:port]`, with nothing after it. */
const origin = z
  .string()
  .transform((value) => value.replace(/\/$/, ""))
  .refine((value) => /^https?:\/\//.test(value) && URL.parse(value)?.origin === value);

const schema = z.object({
  // Goes into a URL path.
  TELEGRAM_BOT_TOKEN: z.string().regex(/^[A-Za-z0-9:_-]+$/),
  TELEGRAM_CHAT_ID: required,
  DATABASE_URL: required,
  // Goes into a host name.
  R2_ACCOUNT_ID: z.string().regex(/^[A-Za-z0-9-]+$/),
  R2_ACCESS_KEY_ID: required,
  R2_SECRET_ACCESS_KEY: required,
  R2_BUCKET: required,
  APP_PASSCODE: z.string().min(8),
  SESSION_SECRET: z.string().min(32),
  WEB_ORIGIN: origin,
});

/** The error names the bad variables and never holds their values. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`missing or invalid environment variables: ${names.join(", ")}`);
  }
  const v = result.data;
  return {
    telegramBotToken: v.TELEGRAM_BOT_TOKEN,
    telegramChatId: v.TELEGRAM_CHAT_ID,
    databaseUrl: v.DATABASE_URL,
    r2: {
      accountId: v.R2_ACCOUNT_ID,
      accessKeyId: v.R2_ACCESS_KEY_ID,
      secretAccessKey: v.R2_SECRET_ACCESS_KEY,
      bucket: v.R2_BUCKET,
    },
    appPasscode: v.APP_PASSCODE,
    sessionSecret: v.SESSION_SECRET,
    webOrigin: v.WEB_ORIGIN,
  };
}

const DEFAULT_PORT = 8080;

export function resolvePort(value: string | undefined): number {
  if (!value) return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  return port;
}
