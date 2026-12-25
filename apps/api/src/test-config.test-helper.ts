import type { Config } from "./config.js";

/** Fake values only. */
export const testEnv = {
  TELEGRAM_BOT_TOKEN: "test-bot-token",
  TELEGRAM_CHAT_ID: "-1001",
  DATABASE_URL: "postgres://test@localhost/test",
  R2_ACCOUNT_ID: "testaccount",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  R2_BUCKET: "test-bucket",
  APP_PASSCODE: "test-passcode",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  WEB_ORIGIN: "https://web.example.test",
};

export const testConfig: Config = {
  telegramBotToken: testEnv.TELEGRAM_BOT_TOKEN,
  telegramChatId: testEnv.TELEGRAM_CHAT_ID,
  databaseUrl: testEnv.DATABASE_URL,
  r2: {
    accountId: testEnv.R2_ACCOUNT_ID,
    accessKeyId: testEnv.R2_ACCESS_KEY_ID,
    secretAccessKey: testEnv.R2_SECRET_ACCESS_KEY,
    bucket: testEnv.R2_BUCKET,
  },
  appPasscode: testEnv.APP_PASSCODE,
  sessionSecret: testEnv.SESSION_SECRET,
  webOrigin: testEnv.WEB_ORIGIN,
};
