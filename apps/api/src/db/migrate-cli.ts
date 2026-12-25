import { createPgDb } from "./db.js";
import { runMigrateCli } from "./migrate.js";

process.exitCode = await runMigrateCli(process.env, console.log, createPgDb);
