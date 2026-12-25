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

## Faces and people

- After an image is stored, the browser detects faces on a copy of at most 1600 px. The library is
  loaded by dynamic import on the first image. Its three models (SSD MobileNet V1, 68 landmarks,
  recognition; about 12 MB) are copied from the package to `apps/web/public/models` before `dev`
  and `build`, and served by the web app. Nothing comes from a CDN.
- A failed or hung step (detection 120 s, thumbnail decode 45 s, each save 60 s) is skipped; the
  upload still succeeds. A timeout cannot interrupt work that blocks the page.
- A face joins the person whose centroid (`avg(embedding)`, over files not deleted) is nearest,
  if within euclidean distance 0.55, else it starts a new person. Two faces in one photo never
  join the same person.
- Saving faces and merging run under one advisory lock. Sending a file's faces again keeps each
  unchanged face with its person. Embeddings are never returned to clients.
- Boxes are stored in the original image's pixels.

## Requests

The web app proxies `/api/*` to `apps/api` with a Next.js rewrite, so the session cookie is
first-party. Chunk uploads and downloads do not go through Vercel: the browser calls `apps/api`
directly with short-lived signed URLs.

## API

JSON errors are `{ "error": string }`. Response types are in `packages/shared/src/api-types.ts`.
"Session" means the cookie, plus `Origin` equal to `WEB_ORIGIN` on anything but GET.

| Route | Access | Result |
| --- | --- | --- |
| `GET /health` | open | `{ok: true}` |
| `POST /auth/login` `{passcode}` | `Origin` | 204 and the cookie; 401; 429 after 10 failures in 15 min |
| `POST /auth/logout`, `GET /auth/session` | session | 204; 200 |
| `POST /files` `{fileName, mimeType, size, sha256}` | session | 201 with chunk URLs, or 200 `{duplicate}`; 413 over 2,000,000,000 bytes |
| `PUT /files/:id/chunks/:index` (raw body) | signed URL, 2 h | `{index, complete}`; 503 with `Retry-After` beyond 4 uploads at once |
| `GET /files?category=&limit=&cursor=` | session | complete files, newest first |
| `GET /files/:id` | session | summary; 409 while pending |
| `DELETE /files/:id` | session | 204, soft delete |
| `POST /files/:id/download-link` | session | `{path, size, chunks}`, valid 5 min |
| `GET /files/:id/content` | signed URL or session | the file as an attachment |
| `POST /files/:id/thumbnail` | session | R2 PUT URL, WebP up to 200,000 bytes |
| `POST /files/:id/thumbnail/confirm` | session | 204 |
| `POST /files/:id/faces` `{faces: [{embedding, box}]}` | session | 204; replaces the file's faces (50 at most); complete images only |
| `GET /people` | session | `{people: [{id, name, faceCount, photoCount, thumbnailUrl}]}`, only those with a photo |
| `GET /people/:id/files?limit=&cursor=` | session | the person's photos, newest first |
| `PATCH /people/:id` `{name}` | session | 204; 1 to 100 characters, or null |
| `POST /people/:id/merge` `{sourceId}` | session | 204; the source's faces move here; the target's name wins |

`chunkUploadUrls` and `path` are relative to the API's own address, not the `/api` proxy. A
browser may see a network error in place of an early reply to an upload (the server stops reading
an unwanted body after 0.5 s), so retry uploads: sending a stored chunk again is safe.

An upload that sends nothing for 30 s is aborted with 408 and frees its slot. A download is aborted
when Telegram sends nothing for 30 s; the 30 s rule puts no cap on total time, and waiting
for a slow client does not count. Deleting a file while a chunk is in flight leaves it pending, and
that upload answers 404.

A download that fails part way drops the connection, so it never looks complete. The SHA-256 of a
file is what the browser claimed; the API does not recompute it.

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
