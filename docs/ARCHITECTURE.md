# Architecture

This records the intended design. `docs/FEATURE_MAP.md` says what exists today.

## Parts

- `apps/web`: Next.js, hosted on Vercel.
- `apps/api`: backend proxy, hosted on Render (512 MB RAM max).
- `packages/shared`: types, MIME classifier, chunking.

## Storage

- Postgres with pgvector (Neon or Supabase free tier) holds `files`, `file_chunks`, `thumbnails`,
  `faces` and `people`.
- Thumbnails live on Cloudflare R2 (10 GB free), so scrolling never hits Telegram per image.

## Telegram

- Upload with `sendDocument` always, never `sendPhoto` or `sendVideo` (they compress).
- Never store download URLs: they expire and contain the bot token.
- Store `telegram_message_id` and `telegram_file_id`. Downloads stream through `apps/api`.
- Files over 20 MB are split before upload (the standard Bot API `getFile` limit is 20 MB).
  The browser splits the file and sends one chunk per request, as a raw body, directly to
  `apps/api` (not through Vercel), so API memory stays bounded.

## Faces

Face embeddings (face-api.js, 128 numbers) are computed in the browser.
The backend only stores and clusters them.

## Access control

Added by the project manager, **pending owner approval**.

One shared access code, env `API_ACCESS_TOKEN`, sent as a Bearer token. The API refuses every data
request if it is unset. Browser downloads use short-lived HMAC-signed links.

## Dependencies

Keep this list up to date. New ones need the owner's approval.

| Package | Why |
| --- | --- |
| `next` | Web framework for `apps/web`, runs on Vercel |
| `react`, `react-dom` | UI library required by Next.js |
| `@types/react`, `@types/react-dom` | Types for React |
| `typescript` | Type checking and compiling (pinned within `typescript-eslint` support) |
| `vitest` | Test runner |
| `eslint`, `@eslint/js` | Linting and the recommended rules |
| `typescript-eslint` | Lint TypeScript |
| `globals` | Global variable lists for the ESLint config |
| `@types/node` | Node types (major matches Node 22) |
| `pg` | Postgres client for `apps/api` |
| `@types/pg` | Types for `pg` |
| `@electric-sql/pglite`, `@electric-sql/pglite-pgvector` | In-memory Postgres with pgvector, tests only |
