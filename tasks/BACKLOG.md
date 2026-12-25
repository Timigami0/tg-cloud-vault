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
| [x] | Pure MIME classifier: photos, videos, zipped, files | `packages/shared/src/mime.test.ts` > "classifyMime", passed via `./scripts/check.sh` (local) |
| [x] | Chunk split and manifest for files over 20 MB | `packages/shared/src/chunking.test.ts` > "planChunks", "chunkFileName", "buildManifest", "validateManifest", passed via `./scripts/check.sh` (local) |
| [x] | Unit tests in `packages/shared` | `pnpm exec vitest run packages/shared`: 40 passed; `./scripts/check.sh` exit 0 (local) |

## CARD-003: Postgres and pgvector schema

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | Schema for `files`, `file_chunks`, `thumbnails`, `faces` (vector), `people` | `apps/api/src/db/schema.test.ts` > "schema" on real Postgres 16 with pgvector, passed via `./scripts/check.sh` (local) |
| [x] | `files.sha256`, soft delete (`deleted_at`), partial listing index | `schema.test.ts` > "soft-deletes a file and keeps its row and chunks", "allows two files with the same hash", "has the listing and face indexes" (local) |
| [x] | Migration runner and schema unit tests | `migrate.test.ts`, `db.test.ts`, `test-server.test.ts`: `pnpm install --frozen-lockfile && ./scripts/check.sh` exit 0, 107 tests passed (local; CI not run yet for this card) |

## CARD-004: API upload and stream proxy

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | API on Hono with zod input validation | `app.test.ts` > "POST /files", "listing", "thumbnails", "errors", passed via `./scripts/check.sh` (local; CI not run yet for this card) |
| [x] | `sendDocument` and `getFile` streaming wrapper (mocked Telegram in tests) | `telegram.test.ts`, `content.test.ts`, passed via `./scripts/check.sh` (local; CI not run yet for this card). Not tried against Telegram |
| [x] | R2 presigned thumbnail upload | `storage.test.ts`, `app.test.ts` > "thumbnails", passed via `./scripts/check.sh` (local; CI not run yet for this card). Not tried against R2 |
| [x] | Metadata endpoints | `app.test.ts` > "listing", "DELETE /files/:id", passed via `./scripts/check.sh` (local; CI not run yet for this card) |
| [x] | Passcode sign-in (`APP_PASSCODE`) with HttpOnly signed session cookie (`SESSION_SECRET`) | `auth.test.ts`, `app.test.ts` > "access", "login limit", passed via `./scripts/check.sh` (local; CI not run yet for this card) |
| [x] | Short-lived signed URLs for direct chunk upload and download | `auth.test.ts` > "signed paths", `app.test.ts` > "rejects a tampered, reused or expired signature", "round-trips a two-chunk file byte for byte", passed via `./scripts/check.sh` (local; CI not run yet for this card) |
| [x] | Exact duplicates found by SHA-256 | `app.test.ts` > "returns the stored file instead of a duplicate", "does not count a pending, deleted or different-size file as a duplicate", passed via `./scripts/check.sh` (local; CI not run yet for this card) |
| [x] | Delete is soft (`deleted_at`), no Telegram `deleteMessage` | `app.test.ts` > "soft-deletes: the row and chunks stay, and the file is gone everywhere", passed via `./scripts/check.sh` (local; CI not run yet for this card) |

## CARD-005: tabbed web UI

| Done | Item | Evidence |
| --- | --- | --- |
| [ ] | Files, Photos, Videos, Zipped tabs | |
| [ ] | Upload flow with browser chunking | |
| [ ] | Thumbnails loaded from R2 | |
| [ ] | Passcode sign-in screen; `/api/*` Next rewrite to the API | |
| [ ] | Browser SHA-256 (skip exact duplicates) and WebP thumbnails (max 400 px) | |
| [ ] | Mobile-first dark mode, clean photo grid, drag-and-drop multi-file uploader | |
| [ ] | Multi-select ZIP download in the browser (`fflate`) | |

## CARD-006: browser face detection and People tab

| Done | Item | Evidence |
| --- | --- | --- |
| [ ] | Face embeddings computed in the browser (`@vladmandic/face-api`) | |
| [ ] | API stores vectors and clusters them | |
| [ ] | People tab with named clusters and a clean photo grid | |
| [ ] | Multi-select ZIP download from People (`fflate`) | |
