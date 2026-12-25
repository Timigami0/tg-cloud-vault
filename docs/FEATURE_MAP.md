# Feature map

| Feature | Files | Tests | Status |
| --- | --- | --- | --- |
| Secret boundary gate | `scripts/check-boundary.sh` | `scripts/check-boundary.test.ts` | done |
| Repo check script and CI | `scripts/check.sh`, `.github/workflows/ci.yml` | `./scripts/check.sh` | done; CI green on PR 1 and PR 2 |
| API health endpoint | `apps/api/src/app.ts`, `apps/api/src/server.ts` | `apps/api/src/app.test.ts` | done |
| API config from env | `apps/api/src/config.ts` | `apps/api/src/config.test.ts` | done |
| Passcode sign-in, session cookie, signed URLs, login limit, CORS | `apps/api/src/auth.ts`, `apps/api/src/app.ts` | `apps/api/src/auth.test.ts`, `app.test.ts` > "access", "login limit" | done |
| Telegram client (`sendDocument`, `getFile` streaming) | `apps/api/src/telegram.ts` | `apps/api/src/telegram.test.ts` (fake fetch) | done; not tried against Telegram |
| R2 presigned URLs | `apps/api/src/storage.ts` | `apps/api/src/storage.test.ts` | done; not tried against R2 |
| Chunk upload, duplicate skip, listing, soft delete, thumbnail record | `apps/api/src/app.ts`, `apps/api/src/files.ts` | `apps/api/src/app.test.ts` | done |
| Streaming download | `apps/api/src/content.ts` | `apps/api/src/content.test.ts` | done |
| Idle timeouts for uploads and downloads | `apps/api/src/timeout.ts`, `apps/api/src/http.ts`, `apps/api/src/content.ts` | `apps/api/src/timeouts.test.ts` | done |
| Render blueprint and deploy steps | `render.yaml`, `docs/DEPLOY.md` | build and start commands run locally | not deployed |
| Web sign-in, `/api/*` rewrite, API client | `apps/web/components/{App,LoginScreen}.tsx`, `apps/web/lib/api.ts`, `apps/web/next.config.ts` | `apps/web/lib/api.test.ts`, `next-config.test.ts`, `components.test.tsx` > "LoginScreen" | done; not deployed |
| Files, Photos, Videos, Zipped tabs with "load more" | `apps/web/components/{Library,Tabs,FileBrowser,FileList,MediaGrid,BrowseStatus,PhotosSection}.tsx` | `components.test.tsx` > "Tabs", "FileList", "MediaGrid", "BrowseStatus"; `lib/list.test.ts`, `format.test.ts` | done |
| Uploader: drag and drop, SHA-256, chunks, retries, one file at a time | `apps/web/lib/{upload,queue}.ts`, `components/UploadPanel.tsx` | `lib/upload.test.ts`, `queue.test.ts`, `busy.test.ts`, `list.test.ts`, `components.test.tsx` > "UploadItems" | done; not tried against Telegram |
| Browser thumbnails (WebP, JPEG fallback, max 400 px) | `apps/web/lib/thumbnail.ts`, `apps/api/src/app.ts` | `lib/thumbnail.test.ts`, `app.test.ts` > "thumbnails" | done; not tried against R2 or real Safari |
| Selection, ZIP download (500 MB cap), single download, soft delete | `apps/web/lib/{zip,leave-guard}.ts`, `components/SelectionBar.tsx` | `lib/zip.test.ts`, `leave-guard.test.ts`, `components.test.tsx` > "SelectionBar" | done |
| Face detection in the browser, models served from `/models` | `apps/web/lib/faces.ts`, `scripts/copy-models.mjs`, `lib/upload.ts` | `lib/faces.test.ts`, `upload.test.ts`, `copy-models.test.ts`; Chromium run on face-api's sample photos | done; not tried on a phone |
| Face storage and clustering, people routes | `apps/api/src/{people,app,files}.ts`, `packages/shared/src/faces.ts` | `apps/api/src/people.test.ts`, `packages/shared/src/faces.test.ts` | done |
| People view: grid, a person's photos, rename, merge | `apps/web/components/{PhotosSection,People}.tsx`, `usePeople.ts` | `components/people.test.tsx`; Chromium run | done |
| MIME classifier | `packages/shared/src/mime.ts` | `packages/shared/src/mime.test.ts` | done |
| File chunking and manifest | `packages/shared/src/chunking.ts` | `packages/shared/src/chunking.test.ts` | done |
| Incremental SHA-256 | `packages/shared/src/sha256.ts` | `packages/shared/src/sha256.test.ts` | done |
| Database schema | `apps/api/migrations/001_init.sql` | `apps/api/src/db/schema.test.ts` | done, not applied to a hosted database yet |
| Migration runner (`pnpm --filter @tgcv/api migrate`, after build) | `apps/api/src/db/migrate.ts`, `apps/api/src/db/migrate-cli.ts` | `apps/api/src/db/migrate.test.ts` | done |
| Database access (pg pool) | `apps/api/src/db/db.ts` | `apps/api/src/db/db.test.ts` | done |
