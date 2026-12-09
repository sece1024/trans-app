# Copilot Instructions

## Project Overview

**TransApp** is a local-network file/clipboard/image sharing tool. It runs as a single Express server that serves the React frontend as static files and exposes a REST API. The app can be packaged into standalone binaries (`trans`) using Bun's built-in compile feature, with cross-compilation support for macOS arm64 and Linux arm64.

## Monorepo Structure

- `backend/` — Express server running on Bun (entry: `src/index.js`)
- `frontend/` — React Vite app (dev proxy `/api` → `http://localhost:5001`)
- Root `package.json` — runs both with `concurrently`
- Root `pnpm-workspace.yaml` — single pnpm workspace: one `pnpm install` at the repo root installs both packages (single root `pnpm-lock.yaml`); `allowBuilds` whitelist lives here too
- Runtime: **Bun** (backend), **Node.js** (frontend Vite)
- Package manager: **pnpm** (never npm/yarn/npx)

## Commands

### Development
```bash
# Run both frontend and backend together (from repo root)
pnpm start

# Backend only (port 5001, hot-reload via bun --watch)
cd backend && pnpm run dev

# Frontend only (Vite dev server, port 5173)
cd frontend && pnpm run dev
```

### Formatting (backend only)
```bash
cd backend && pnpm run style:check   # check Prettier
cd backend && pnpm run style:format  # auto-fix
```

### Building standalone binaries
```bash
cd backend && pnpm run build         # builds frontend first, then compiles via Bun into backend/dist/
cd backend && bun scripts/build.mjs --skip-frontend   # skip frontend build (assumes frontend/build/ exists)
```

The build uses `bun build --compile` with cross-compilation. It produces two target directories:
- `dist/darwin-arm64/` — macOS Apple Silicon (M-series)
- `dist/linux-arm64/` — Linux ARM64 (Raspberry Pi)

Each target contains only the `trans` binary and a `public/` directory (frontend assets). No native addons needed — `bun:sqlite` is built into the Bun runtime.

## Architecture

### Request flow (production)
Express serves a `public/` directory (next to the binary) as static files. All API routes are prefixed `/api`. Any unmatched route returns `index.html` (SPA fallback).

### Request flow (development)
Frontend Vite dev server (`localhost:5173`) proxies `/api` calls to `localhost:5001` via `server.proxy` in `frontend/vite.config.js`.

### Backend layers
```
src/index.js          → loads dotenv, starts the Express app
src/app.js            → builds/configure the Express app (middleware, routes, error handler); exported for tests
src/routes/           → thin Express routers; fileRoutes/imageRoutes are built from the shared crudRouter.js factory (upload/list/download/inline-get/delete), clipboardRoutes.js (REST + SSE events), systemRoutes.js
src/services/         → business logic (BaseService ← FileService; ClipboardService singleton; clipboardEvents = SSE client Set)
src/db/               → bun:sqlite instance (database.js) + active-record-style model (ContentItem.js)
src/config/           → multer storage factories (multer.js), logger wrapper (logger.js), paths (paths.js), shared limits (limits.js)
src/middleware/       → errorHandler.js, sanitizeFilename.js, rateLimiter.js, requireDiskSpace.js, originGuard.js
src/utils/            → IP/network info, runtime.js (compiled-binary detection), contentDisposition.js, decodeFilename.js, streamResponse.js, pagination.js, diskSpace.js, normalizeCategory.js
```

**Service inheritance**: `BaseService` provides `getFilePath()`, `exists()`, `delete()`, `deleteBatch()` (returns `{ deleted, notFound, failed }`), `createReadStream()`, `getOriginalName()` / `getTimestamp()` (reverse the `Date.now()-` storage-name prefix), and `list()` (paginated: returns `{ items, total, hasMore, nextCursor }`). `ClipboardService` is independent (DB only) and exported as a singleton (`module.exports = new ClipboardService()`). `FileService` is exported as a class (instantiated in routes with the upload dir path; `{ includeSize: true }` adds file sizes to `list()` for the files endpoint). `BaseService.delete()` catches `ENOENT` and returns `false` (not found) rather than pre-checking with `existsSync`.

### Frontend layers
```
src/pages/            → route-level components (FileUpload, ImageUpload, SharedClipboard, NotFound)
src/components/       → reusable UI (Toast, UploadZone, EmptyState, ThemePicker, ServerInfo, ResourceGrid, ImagePreview, CategoryField)
src/hooks/usePaginatedList.js → generic cursor-pagination hook (items / hasMore / loadingMore / isLoading / total / loadMore / reload)
src/hooks/useResourceList.js  → domain hook on top of usePaginatedList: shared error toasts + single-item delete flow (deletingId / handleDelete) for the three pages
src/api/client.js     → single fetch wrapper (api object); throws ApiError on non-OK responses
src/context/          → ToastContext (useToast hook; toast(message, type))
src/utils/animations.js  → Framer Motion variants (containerVariants, cardVariants) used across pages
src/utils/uploadHelpers.js → downloadFile(), copyLink(), checkDiskSpace(file, availableBytes) — use these, not raw fetch/anchor
src/utils/uploadLimits.js  → front-end mirror of backend src/config/limits.js (MAX_CLIPBOARD_LENGTH / DEFAULT_MAX_CLIPBOARD_HISTORY / MAX_CATEGORY_LENGTH — no file/image size caps: uploads are limited only by free disk space); drift is caught by backend/test/limits.test.js; the clipboard history cap itself comes from /api/server-info
src/utils/detectCategory.js → detectCategory(text) suggests a clipboard category (magnet → torrent, single http(s) URL → Link), used as an editable default in SharedClipboard
src/utils/clipboardCategories.js → pure clipboard-category logic: normalizeCategoryInput / sameCategory (mirror the backend normalizer), buildCategoryChips (filter-bar chips incl. the no-dead-end placeholders), getSafeStorage + read/writeStoredCategoryFilter (remembers the active filter)
src/utils/formatClipTime.js → formatClipTime(iso, now) compact card timestamp (刚刚 / N 分钟前 / HH:mm / 昨天 HH:mm / M月D日); formatClipTimeExact for the title tooltip
src/components/CategoryField.js → category input + tappable existing-category chips; replaces `<datalist>`, which iOS Safari does not support
src/utils/copyToClipboard.js → copyToClipboard(text) with execCommand fallback for non-secure contexts (plain-HTTP LAN access)
src/utils/fileIcon.js  → fileIcon(name) picks an emoji by extension, falls back to 📁
```

### Data persistence
- SQLite database: `data/database.sqlite` (at `process.cwd()` at runtime; override root via `DATA_DIR` env, see `src/config/paths.js`)
- Uploaded files: `data/uploads/files/`
- Uploaded images: `data/uploads/images/`

## CSS Architecture

Styles are split under `frontend/src/styles/`, organised into named `@layer` blocks in this order: `tokens → reset → layout → components → utilities`. Files: `tokens.css` (declares the layer order first), `base.css` (reset + layout), `components.css`, `animations.css` (utilities); imported in that order in `App.js`.

**Color system (OKLCH)**
- Primitives: `--lch-primary`, `--lch-danger`, `--lch-accent` — raw `L% C H` values.
- Semantic tokens: `--color-primary`, `--color-bg-card`, `--color-ink`, etc., built with `oklch(var(--lch-*))`.
- Five themes: `light` (the `:root` default) plus `[data-theme]` overrides `dark`, `forest`, `sunset`, `ocean` — each overrides only the primitives.
- Hover/active variants: use `filter: brightness(0.92)` instead of separate color tokens. Use `color-mix()` for derived surfaces (e.g. `--color-primary-bg`).

**Spacing**
- Horizontal spacing: `--inline-space: 1ch` (character-width units).
- Vertical spacing: `--block-space: 1rem`.
- Responsive breakpoint: `max-width: 100ch` — "is there room for content?" not a device size.

**Loading spinner**
- Pure CSS three-dot spinner via `-webkit-mask` / `mask` with `radial-gradient` + `@keyframes spinner-bounce`.
- Usage: `<span className="spinner" aria-label="…" />`. Inherits color via `currentColor`.

## Key Conventions

- **File upload filename encoding**: multer receives filenames as `latin1`; always decode via `decodeFilename()` in `src/utils/decodeFilename.js` before using or returning filenames.
- **Uploaded file naming**: both files and images get a `Date.now()-originalName` prefix; reverse it with `BaseService.getOriginalName(filename)` (strips everything before the first `-`). `BaseService.getTimestamp()` parses the prefix for sorting. Same-ms collisions get an incrementing suffix via `uniqueName` in `src/config/multer.js`.
- **Production vs. dev detection**: `utils/runtime.js` exports `isCompiled()` which checks `process.isBun` plus a `public/` dir next to `process.execPath` — returns `true` when running as the compiled `trans` binary, `false` when running via `bun` or `node`.
- **Logger**: `src/config/logger.js` is a thin wrapper over `console` (prefixes ISO timestamps). Use `logger.info/warn/error`.
- **All API routes** are registered under the `/api` prefix in `app.js`.
- **sanitizeFilename middleware**: use `sanitizeFilename('paramName')` on any route that takes a filename param to prevent path traversal.
- **Rate limiting**: write methods (POST/PUT/PATCH/DELETE) under `/api` are rate-limited per IP via `src/middleware/rateLimiter.js`.
- **Origin guard (CSRF)**: the same write methods also reject requests whose `Origin` header is present but neither LAN/localhost nor same-origin, with 403 (`src/middleware/originGuard.js`). Requests without `Origin` (curl, `.rest` clients) pass. `cors()` alone only withholds response headers — it does not block the request, so a cross-site multipart form could otherwise upload files.
- **Filename validation**: `isValidFilename()` also rejects control characters (`\x00-\x1f`) so paths fail as 400 instead of making `fs` throw a bare 500; multer strips directory components at upload (busboy `basename`) and replaces control chars in stored names.
- **Database model**: `ContentItem` in `src/db/ContentItem.js` uses `bun:sqlite` prepared statements (not an ORM). Table name is `Contents`, ordered by `rowid DESC`. Methods: `ContentItem.create()`, `ContentItem.findAll({ limit, category })`, `ContentItem.findAllAfter(cursor, limit, category)`, `ContentItem.count({ category })`, `ContentItem.categorySummary()`, `ContentItem.updateCategory(id, category)`, `ContentItem.destroy(id)`. `destroy()` uses `SELECT changes()` to get the affected row count since `bun:sqlite`'s `stmt.run()` returns `undefined`.
- **CORS / Origin guard**: exact hostname match only — `localhost`, `[::1]`, 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16. Prefix regexes are forbidden (`localhost.evil.com` must be rejected).
- **Upload size limit**: no fixed cap for files or images — only free disk space. `config/multer.js` sets multer's `fileSize` per request to the current available bytes, so `LIMIT_FILE_SIZE` means the disk filled up and `errorHandler.js` answers 507 with the remaining space (`error.availableBytes`). `middleware/requireDiskSpace.js` rejects early with 507 below `MIN_UPLOAD_FREE_BYTES` (1 MB). The frontend pre-checks via `GET /api/disk-space` with `checkDiskSpace()` before uploading. Non-image MIME types are still rejected for images.
- **Category identity**: `utils/normalizeCategory.js` applies Unicode NFC + whitespace collapse; identity ignores case (`COLLATE NOCASE` in `db/ContentItem.js`), so `Link`/`link` is one category. The display spelling follows the newest entry (`resolveCategory()`), and `categorySummary()` aggregates in JS so it cannot split on case.
- **Clipboard history cap**: `MAX_CLIPBOARD_HISTORY` in `src/config/limits.js` — default 50 (`DEFAULT_MAX_CLIPBOARD_HISTORY`, mirrored by `frontend/src/utils/uploadLimits.js` and checked by `test/limits.test.js`), overridable by the `MAX_CLIPBOARD_HISTORY` env var through `utils/envInt.js` (invalid values warn and fall back, clamped to 1–1000). The effective value is published on `GET /api/server-info` as `maxClipboardHistory`, and the frontend reads it from there instead of hardcoding.
- **Clipboard limit**: single clipboard entry capped at 10000 chars (`MAX_CLIPBOARD_LENGTH` in `src/config/limits.js`) and `deviceInfo` at 256 chars (`MAX_DEVICE_INFO_LENGTH` in `clipboardRoutes.js`); violations return 400. The SSE endpoint `/api/clipboard/events` allows at most 64 concurrent clients (`MAX_CLIENTS` in `services/clipboardEvents.js`), extra connections get 503. Events carry the change (`type` + `item`/`id`/`category`/`originId`) and write requests send `X-Client-Id`, so clients patch their list locally and ignore their own echo (`frontend/src/utils/clipboardListPatch.js`) instead of refetching the first page.
- **Clipboard category**: one optional category per entry, ≤ 32 chars (`MAX_CATEGORY_LENGTH`), normalized via `src/utils/normalizeCategory.js` (whitespace collapsed; blank/null = uncategorized). Filtering semantics: `undefined` = all, `null` = uncategorized, string = exact match. `POST` and `PATCH` return 400 on invalid categories; frontend suggests `torrent` for magnet links and `Link` for single URLs (`frontend/src/utils/detectCategory.js`).
- **Clipboard category UI**: the share form and the in-card editor both use `components/CategoryField.js` (input + tappable chips). Never reintroduce `<datalist>` — iOS Safari ignores it, leaving phone users unable to pick an existing category. The filter bar keeps a zero-count placeholder chip for the active category and for 未分类, so emptying a filter can never trap the user on a blank list; the page also remembers the active filter in `localStorage` and centres it inside the horizontally scrolling bar.
- **Mobile (≤ 100ch)**: the sidebar collapses to brand + theme on row 1 and the three nav entries on row 2; the clipboard filter bar becomes sticky and horizontally scrollable; text inputs are bumped to `16px` so iOS does not zoom the page on focus; interactive chips/buttons keep a ≥ 44px touch target; layout height uses `100dvh` with `env(safe-area-inset-*)` padding.
- **Tests**: backend `bun test --isolate` (`backend/test/`), frontend `vitest run` (`frontend/test/`). Frontend also runs ESLint (`pnpm run lint`) and TypeScript checkJs (`pnpm run typecheck`). CI runs all via `.github/workflows/ci.yml`.
- **Mixed languages**: UI strings and some comments are in Chinese; code/API responses use English.

## Error Handling Pattern

Routes use try/catch and pass errors to Express's error handler via `next(err)`. The global `errorHandler` middleware (`src/middleware/errorHandler.js`) logs and responds:
- `entity.parse.failed` (invalid JSON body) → 400 "Invalid JSON body"
- `LIMIT_FILE_SIZE` → 400 "File too large"
- `INVALID_IMAGE_TYPE` → 400 (multi-image MIME filter rejection)
- `ENOSPC` → 507 "存储空间不足" (disk full)
- `err.status < 500` → use `err.message` in response
- Otherwise → 500 "Internal server error"

In services and routes, re-throw with cause to preserve the stack:
```js
throw new Error('Failed to save clipboard', { cause: error });
```

## API Routes Reference

List endpoints (`GET /api/files`, `/api/images`, `/api/clipboard`) accept `?limit=&cursor=` (cursor = last item's name/rowid) and return `{ items, total, hasMore, nextCursor }`. Default page size is 50 (`DEFAULT_PAGE_SIZE`), capped at 100 (`MAX_PAGE_SIZE`), both in `src/utils/pagination.js`; services must apply the default themselves.

### Files
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/files/upload` | Upload file (no size cap, limited by free disk space) |
| GET | `/api/files` | List files (paginated) |
| GET | `/api/files/:fileName` | Serve file content inline (CSP sandbox) |
| GET | `/api/download/:fileName` | Download file (attachment) |
| DELETE | `/api/files` | Batch delete `{ filenames: [...] }` |
| DELETE | `/api/files/:fileName` | Delete file |

### Images
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/images/upload` | Upload image (image MIME only; no size cap, limited by free disk space) |
| GET | `/api/images` | List images (paginated) |
| GET | `/api/images/:filename` | Serve image |
| GET | `/api/images/download/:filename` | Download image |
| DELETE | `/api/images/:filename` | Delete image |

### Clipboard
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/clipboard` | Save text `{ text, deviceInfo, category? }` (category ≤ 32 chars) |
| GET | `/api/clipboard` | Get history (paginated; `?category=` filters by exact name, empty value = uncategorized) |
| GET | `/api/clipboard/categories` | Category summary `{ categories: [{ name, count }], uncategorized, total }` |
| PATCH | `/api/clipboard/:contentId` | Set/clear category `{ category }` (`null` = clear); 400 without the field, 404 unknown id |
| PUT | `/api/clipboard/categories/:name` | Rename a category `{ name }`; target already exists = merge; 400 on blank/non-string name, 404 when the source is gone |
| DELETE | `/api/clipboard/categories/:name` | Clear a category (its entries become uncategorized; rows are kept); 404 when the category is gone |
| DELETE | `/api/clipboard/:contentId` | Delete entry |
| GET | `/api/clipboard/events` | SSE stream; pushes `{ type: 'created'\|'updated'\|'deleted'\|'category-renamed'\|'category-cleared', item?, id?, category?, from?, to?, originId? }` on save/category-update/category-rename/category-clear/delete; max 64 clients, then 503 |

### System
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/server-info` | Server IP, port info |
| GET | `/api/disk-space` | Upload filesystem free bytes (`{ availableBytes }`), fresh per call for the upload pre-check |

## Adding New Features

### New backend API
1. Add router in `src/routes/`, mount under `/api` in `app.js`
2. Business logic in `src/services/` — extend `BaseService` if file-based
3. DB operations: add prepared-statement methods to `ContentItem.js`
4. Apply `sanitizeFilename('param')` on any route with filename params
5. Run `cd backend && pnpm run style:format`

### New frontend page
1. Create page component in `src/pages/`
2. Add `<Route>` in `App.js`
3. API calls via `src/api/client.js` — add new methods to the `api` object
4. File downloads via `downloadFile()` from `src/utils/uploadHelpers.js`

## Manual Testing

`request/` directory contains REST Client (`.rest`) files for manually testing all API endpoints.
