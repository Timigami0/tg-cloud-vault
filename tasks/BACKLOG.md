# Backlog

A row stays open until the Evidence column names a test plus the command or CI run that passed.

## CARD-001: repo bootstrap and boundary gate

| Done | Item | Evidence |
| --- | --- | --- |
| [x] | pnpm workspaces (switched from npm): `apps/web`, `apps/api`, `packages/shared` | `pnpm install --frozen-lockfile && ./scripts/check.sh` exit 0 (local) |
| [x] | Boundary gate blocks the three server secret names in `apps/web` and `packages/shared` | `scripts/check-boundary.test.ts` > "check-boundary.sh", passed via `./scripts/check.sh` |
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
| [x] | Schema for `files`, `file_chunks`, `thumbnails`, `faces` (vector), `people` | `apps/api/src/db/schema.test.ts` > "schema" (real Postgres 16 with pgvector), passed via `./scripts/check.sh` (local) |
| [x] | Schema validation and unit tests | `schema.test.ts`, `migrate.test.ts`, `db.test.ts`: `./scripts/check.sh` exit 0, 98 tests passed (local; CI not run yet for this card) |

## CARD-004: API upload and stream proxy

| Done | Item | Evidence |
| --- | --- | --- |
| [ ] | `sendDocument` and `getFile` streaming wrapper (mocked Telegram in tests) | |
| [ ] | R2 presigned thumbnail upload | |
| [ ] | Metadata endpoints | |
| [ ] | Access control as in the architecture (pending owner approval) | |

## CARD-005: tabbed web UI

| Done | Item | Evidence |
| --- | --- | --- |
| [ ] | Files, Photos, Videos, Zipped tabs | |
| [ ] | Upload flow with browser chunking | |
| [ ] | Thumbnails loaded from R2 | |

## CARD-006: browser face detection and People tab

| Done | Item | Evidence |
| --- | --- | --- |
| [ ] | Face embeddings computed in the browser (face-api.js) | |
| [ ] | API stores vectors and clusters them | |
| [ ] | People tab with named clusters | |
