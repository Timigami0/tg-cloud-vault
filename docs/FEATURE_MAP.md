# Feature map

| Feature | Files | Tests | Status |
| --- | --- | --- | --- |
| Secret boundary gate | `scripts/check-boundary.sh` | `scripts/check-boundary.test.ts` | done |
| Repo check script and CI | `scripts/check.sh`, `.github/workflows/ci.yml` | `./scripts/check.sh` | done locally; `ci.yml` not run on GitHub yet |
| API health endpoint | `apps/api/src/app.ts`, `apps/api/src/server.ts` | `apps/api/src/app.test.ts` | done |
| API config from env | `apps/api/src/config.ts` | `apps/api/src/config.test.ts` | done |
| Passcode sign-in, session cookie, signed URLs, login limit, CORS | `apps/api/src/auth.ts`, `apps/api/src/app.ts` | `apps/api/src/auth.test.ts`, `app.test.ts` > "access", "login limit" | done |
| Telegram client (`sendDocument`, `getFile` streaming) | `apps/api/src/telegram.ts` | `apps/api/src/telegram.test.ts` (fake fetch) | done; not tried against Telegram |
| R2 presigned URLs | `apps/api/src/storage.ts` | `apps/api/src/storage.test.ts` | done; not tried against R2 |
| Chunk upload, duplicate skip, listing, soft delete, thumbnail record | `apps/api/src/app.ts`, `apps/api/src/files.ts` | `apps/api/src/app.test.ts` | done |
| Streaming download | `apps/api/src/content.ts` | `apps/api/src/content.test.ts` | done |
| Idle timeouts for uploads and downloads | `apps/api/src/timeout.ts`, `apps/api/src/http.ts`, `apps/api/src/content.ts` | `apps/api/src/timeouts.test.ts` | done |
| Render blueprint and deploy steps | `render.yaml`, `docs/DEPLOY.md` | build and start commands run locally | not deployed |
| Web placeholder page | `apps/web/app/` | none (built by `check.sh`) | placeholder |
| MIME classifier | `packages/shared/src/mime.ts` | `packages/shared/src/mime.test.ts` | done |
| File chunking and manifest | `packages/shared/src/chunking.ts` | `packages/shared/src/chunking.test.ts` | done |
| Incremental SHA-256 | `packages/shared/src/sha256.ts` | `packages/shared/src/sha256.test.ts` | done |
| Database schema | `apps/api/migrations/001_init.sql` | `apps/api/src/db/schema.test.ts` | done, not applied to a hosted database yet |
| Migration runner (`pnpm --filter @tgcv/api migrate`, after build) | `apps/api/src/db/migrate.ts`, `apps/api/src/db/migrate-cli.ts` | `apps/api/src/db/migrate.test.ts` | done |
| Database access (pg pool) | `apps/api/src/db/db.ts` | `apps/api/src/db/db.test.ts` | done |
