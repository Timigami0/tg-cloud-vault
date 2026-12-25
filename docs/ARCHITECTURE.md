# Architecture

This records the intended design. `docs/FEATURE_MAP.md` says what exists today.

## Parts

- `apps/web`: Next.js (App Router), hosted on Vercel. Styled with Tailwind CSS.
- `apps/api`: Hono on Node with zod for input validation, hosted on Render (512 MB RAM max).
- `packages/shared`: types, MIME classifier, chunking.

## Storage

- Postgres with pgvector (Neon or Supabase free tier) holds `files`, `file_chunks`, `thumbnails`,
  `faces` and `people`. SQL migrations are plain files, run through `pg`.
- Thumbnails live on Cloudflare R2 (10 GB free), so scrolling never hits Telegram per image.
- Deleting is soft only: it sets `files.deleted_at`. v1 never calls Telegram `deleteMessage`.

## Telegram

- Upload with `sendDocument` always, never `sendPhoto` or `sendVideo` (they compress).
- Never store download URLs: they expire and contain the bot token.
- Store `telegram_message_id` and `telegram_file_id`. Downloads stream through `apps/api`.
- Files over 20 MB are split before upload (the standard Bot API `getFile` limit is 20 MB).

## Browser work

Done in the browser, so the API never buffers a whole file:

- SHA-256 of each file, to skip exact duplicates.
- WebP thumbnails, at most 400 px.
- Splitting into chunks, one chunk per request, as a raw body.
- Multi-select downloads as one ZIP, built with `fflate`.
- Face embeddings (`@vladmandic/face-api`, 128 numbers). The backend only stores and clusters them.

## Requests

The web app proxies `/api/*` to `apps/api` with a Next.js rewrite, so the session cookie is
first-party. Chunk uploads and downloads do not go through Vercel: the browser calls `apps/api`
directly with short-lived signed URLs.

## Access control

- v1 is one shared family library, with no user accounts.
- Signing in takes the shared passcode, env `APP_PASSCODE`.
- The API then sets an HttpOnly session cookie, signed with env `SESSION_SECRET`.
- Both variables exist only in `apps/api`. The boundary gate blocks their names in `apps/web` and
  `packages/shared`.

## Dependencies

Approved by the owner. Keep this list up to date; anything else needs approval first. Some are not
installed yet. The package manager is pnpm (workspaces).

| Package | Why |
| --- | --- |
| `next`, `react`, `react-dom` | Web app (App Router) |
| `tailwindcss`, `@tailwindcss/postcss` | Styling |
| `lucide-react` | Icons |
| `hono`, `@hono/node-server` | API server on Node |
| `zod` | API input validation |
| `pg` | Postgres client, runs the SQL migrations |
| `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | R2 access and presigned URLs |
| `@vladmandic/face-api` | Face embeddings in the browser |
| `fflate` | ZIP downloads in the browser |
| `typescript`, `tsx` | Type checking, compiling and running TypeScript |
| `vitest` | Test runner |
| `eslint`, `@eslint/js`, `typescript-eslint`, `globals` | Linting |
| `@types/node`, `@types/react`, `@types/react-dom`, `@types/pg` | Types |
