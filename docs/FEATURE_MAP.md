# Feature map

| Feature | Files | Tests | Status |
| --- | --- | --- | --- |
| Secret boundary gate | `scripts/check-boundary.sh` | `scripts/check-boundary.test.ts` | done |
| Repo check script and CI | `scripts/check.sh`, `.github/workflows/ci.yml` | `./scripts/check.sh` | done locally; `ci.yml` not run on GitHub yet |
| API health endpoint | `apps/api/src/app.ts`, `apps/api/src/server.ts` | `apps/api/src/app.test.ts` | done |
| Web placeholder page | `apps/web/app/` | none (built by `check.sh`) | placeholder |
| MIME classifier | `packages/shared/src/mime.ts` | `packages/shared/src/mime.test.ts` | done |
| File chunking and manifest | `packages/shared/src/chunking.ts` | `packages/shared/src/chunking.test.ts` | done |
| Database schema | `apps/api/migrations/001_init.sql` | `apps/api/src/db/schema.test.ts` | done, not applied to a hosted database yet |
| Migration runner (`pnpm --filter @tgcv/api migrate`, after build) | `apps/api/src/db/migrate.ts`, `apps/api/src/db/migrate-cli.ts` | `apps/api/src/db/migrate.test.ts` | done |
| Database access (pg pool) | `apps/api/src/db/db.ts` | `apps/api/src/db/db.test.ts` | done |
