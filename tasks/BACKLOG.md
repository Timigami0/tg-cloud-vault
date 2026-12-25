# Backlog

A row stays open until the Evidence column names a test plus the command or CI run that passed.

## CARD-001: repo bootstrap and boundary gate

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | pnpm workspaces (switched from npm): `apps/web`, `apps/api`, `packages/shared` | `pnpm install --frozen-lockfile && ./scripts/check.sh` exit 0 (local) |
| [x] | Boundary gate blocks the five server secret names in `apps/web` and `packages/shared` | `scripts/check-boundary.test.ts` > "check-boundary.sh", passed via `./scripts/check.sh` |
| [x] | API `GET /health` on `PORT` (default 8080) | `apps/api/src/app.test.ts` > "answers GET /health", "resolvePort", passed via `./scripts/check.sh` |
| [x] | `scripts/check.sh` runs gate, typecheck, lint, tests, builds | `./scripts/check.sh` exit 0 (local) |
| [x] | CLAUDE.md, architecture, feature map, backlog, env examples | `git show --stat 72f3126` |
| [x] | CI runs `check.sh` green on the pull request | [CI run 51779214619](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51779214619), PR 1, job `check`: success |

## CARD-002: shared MIME classifier and chunking

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | Pure MIME classifier: photos, videos, zipped, files | `packages/shared/src/mime.test.ts` > "classifyMime", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success; also green on [CI run 51779214619](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51779214619) (PR 1) |
| [x] | Chunk split and manifest for files over 20 MB | `packages/shared/src/chunking.test.ts` > "planChunks", "chunkFileName", "buildManifest", "validateManifest", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success; also green on [CI run 51779214619](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51779214619) (PR 1) |
| [x] | Unit tests in `packages/shared` | `pnpm exec vitest run packages/shared`: 40 passed; `./scripts/check.sh` exit 0 (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success; also green on [CI run 51779214619](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51779214619) (PR 1) |

## CARD-003: Postgres and pgvector schema

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | Schema for `files`, `file_chunks`, `thumbnails`, `faces` (vector), `people` | `apps/api/src/db/schema.test.ts` > "schema" on real Postgres 16 with pgvector, passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | `files.sha256`, soft delete (`deleted_at`), partial listing index | `schema.test.ts` > "soft-deletes a file and keeps its row and chunks", "allows two files with the same hash", "has the listing and face indexes" (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Migration runner and schema unit tests | `migrate.test.ts`, `db.test.ts`, `test-server.test.ts`: `pnpm install --frozen-lockfile && ./scripts/check.sh` exit 0, 107 tests passed (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |

## CARD-004: API upload and stream proxy

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | API on Hono with zod input validation | `app.test.ts` > "POST /files", "listing", "thumbnails", "errors", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | `sendDocument` and `getFile` streaming wrapper (mocked Telegram in tests) | `telegram.test.ts`, `content.test.ts`, passed via `./scripts/check.sh` (local). Not tried against Telegram. [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | R2 presigned thumbnail upload | `storage.test.ts`, `app.test.ts` > "thumbnails", passed via `./scripts/check.sh` (local). Not tried against R2. [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Metadata endpoints | `app.test.ts` > "listing", "DELETE /files/:id", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Passcode sign-in (`APP_PASSCODE`) with HttpOnly signed session cookie (`SESSION_SECRET`) | `auth.test.ts`, `app.test.ts` > "access", "login limit", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Short-lived signed URLs for direct chunk upload and download | `auth.test.ts` > "signed paths", `app.test.ts` > "rejects a tampered, reused or expired signature", "round-trips a two-chunk file byte for byte", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Exact duplicates found by SHA-256 | `app.test.ts` > "returns the stored file instead of a duplicate", "does not count a pending, deleted or different-size file as a duplicate", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |
| [x] | Delete is soft (`deleted_at`), no Telegram `deleteMessage` | `app.test.ts` > "soft-deletes: the row and chunks stay, and the file is gone everywhere", passed via `./scripts/check.sh` (local). [CI run 51783203764](https://github.com/Timigami0/tg-cloud-vault/actions/runs/51783203764), PR 2, job `check`: success |

## CARD-005: tabbed web UI

Local browser run: headless Chrome at 375 and 1280 px, real API and Postgres, fake Telegram and
fake R2, script not kept in the repo.

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | Files, Photos, Videos, Zipped tabs | `components.test.tsx` > "Tabs", "FileList", "MediaGrid", "BrowseStatus", passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); browser run |
| [x] | Upload flow with browser chunking | `lib/upload.test.ts`, `queue.test.ts`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); browser run uploaded a 45 MB file in chunks and downloaded the same bytes |
| [x] | Thumbnails loaded from R2 | `lib/thumbnail.test.ts`, `app.test.ts` > "thumbnails", passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); browser run against a fake R2. Not tried against R2 |
| [x] | Passcode sign-in screen; `/api/*` Next rewrite to the API | `lib/api.test.ts`, `next-config.test.ts`, `components.test.tsx` > "LoginScreen", passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); browser run |
| [x] | Browser SHA-256 (skip exact duplicates) and WebP thumbnails (max 400 px), JPEG where WebP cannot be encoded | `lib/upload.test.ts` > "hashBlob", "sends the SHA-256 and uploads nothing for a duplicate", `thumbnail.test.ts`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); JPEG fallback run in Chrome with a Safari-like canvas. Not tried in Safari |
| [x] | Mobile-first dark mode, clean photo grid, drag-and-drop multi-file uploader | Browser run: no horizontal scroll at either width; a synthetic drop uploaded a file. Not tried on a phone |
| [x] | Multi-select ZIP download in the browser (`fflate`) | `lib/zip.test.ts`, `components.test.tsx` > "SelectionBar", passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); browser run: ZIP contents matched by SHA-256 |

## CARD-006: browser face detection and People tab

Local Chromium run: headless, 375 px, production web build, real API and Postgres, fake Telegram
and fake R2, face-api's own sample photos, script not kept in the repo.

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | Face embeddings computed in the browser (`@vladmandic/face-api`) | `lib/faces.test.ts`, `upload.test.ts`, `copy-models.test.ts`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); Chromium run: 3 faces in each of 3 photos, 128 numbers each. Not tried on a phone |
| [x] | API stores vectors and clusters them | `apps/api/src/people.test.ts` on real Postgres, `packages/shared/src/faces.test.ts`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success). Grouping accuracy on family photos is untested |
| [x] | People tab with named clusters and a clean photo grid | `components/people.test.tsx`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); Chromium run: rename and merge |
| [x] | Multi-select ZIP download from People (`fflate`) | `lib/zip.test.ts`, passed via `./scripts/check.sh` (CI run 51788293002, PR 3, job `check`: success); Chromium run downloaded a ZIP from a person's photos |

## Follow-ups (not started, owner decides)

Found by the checkers. None blocks a first deploy.

- Re-posting two identical face embeddings for one photo can put both on one person.
- Face assignment follows detection order, not closest pair first.
- No test covers the lock in `mergePeople` or the deleted-file filter in the centroid query.
- No face backfill: photos uploaded before detection ran (or where it failed) get no faces.
- People tiles show the whole photo, not a face crop.
- A failed upload leaves a pending row and Telegram messages; nothing cleans them up.
- A single download that fails shows the API's JSON error page.

