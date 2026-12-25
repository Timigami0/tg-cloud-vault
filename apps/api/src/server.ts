import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig, resolvePort } from "./config.js";
import { createPgDb } from "./db/db.js";
import { createStorage } from "./storage.js";
import { createTelegram } from "./telegram.js";

const config = loadConfig(process.env);
const port = resolvePort(process.env.PORT);
const app = createApp({
  config,
  db: createPgDb(config.databaseUrl),
  telegram: createTelegram({ token: config.telegramBotToken, chatId: config.telegramChatId }),
  storage: createStorage(config.r2),
});

serve(
  {
    fetch: app.fetch,
    port,
    // Node's default of 5 minutes is short for a 20 MB chunk on a slow uplink.
    serverOptions: { requestTimeout: 15 * 60_000 },
  },
  () => console.log(`api listening on port ${port}`),
);
