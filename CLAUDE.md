# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A full-stack download manager that wraps `aria2c` for actual downloading, with a BullMQ job queue (Redis-backed) for concurrency control and retries, real-time progress via SSE (Server-Sent Events), and a file/folder management UI. The backend runs on port 5000; the frontend is a Vite/React app served by nginx.

## Development Commands

### Backend
```bash
cd backend
npm install
npm run start:dev     # starts with nodemon (auto-reload)
```

### Frontend
```bash
cd frontend
npm install
npm run dev           # Vite dev server
npm run build         # production build
npm run lint          # ESLint
npm run preview       # preview production build
```

### Docker (full stack)
```bash
docker compose up -d          # starts redis + backend + frontend
docker compose up -d redis    # redis only (for local dev)
docker compose build          # rebuild images
docker compose logs -f        # follow all logs
```

### Tests
```bash
cd backend && npm test   # needs aria2c and tar; uses temporary folders only
```

## Architecture

### Data Flow
1. User submits a URL via `AddDownloadDialog` → POST `/api/download`
2. `DownloadManager.createDownload()` enqueues a job to BullMQ (status: `queued`)
3. BullMQ worker picks up the job (max 3 concurrent) → spawns `aria2c` child process
4. `DownloadManager` parses aria2c stdout for progress, broadcasts updates via `SSEService`
5. Frontend `useDownloads` hook receives SSE events via `EventSource`, updates state
6. On failure, BullMQ retries up to 3 times with exponential backoff (5s, 10s, 20s)
7. On completion/failure/cancel, the download is persisted to SQLite
8. `DownloadsPage` renders the current download status

### Backend (`backend/`)
- **`server.js`** — Express entry point. Mounts routes at `/api/download`, `/api/folders`, `/api/health`, `/api/events` (SSE). Initializes all services and wires up the queue.
- **`services/downloadManager.js`** — Core download logic. `createDownload()` enqueues to BullMQ. `processDownload(job)` is the worker callback that spawns `aria2c`. Handles retries, cancellation, and merges active (in-memory) + history (SQLite) for `GET /api/download`.
- **`services/queueService.js`** — BullMQ queue and worker. Configurable concurrency and retry policy. Connects to Redis.
- **`services/sseService.js`** — SSE server on the same Express port. One-directional: server → all connected clients. Events: `download_queued`, `download_started`, `download_progress`, `download_complete`, `download_cancelled`, `download_retrying`.
- **`services/database.js`** — SQLite persistence via `better-sqlite3`. Stores completed/failed/cancelled downloads. WAL mode for performance.
- **`services/logger.js`** — File-based logging to `logs/app.log` and `logs/downloads.log`.
- **`routes/downloadRoutes.js`** — POST (start/enqueue), GET (list all active+history), POST `/:id/retry` (retry failed), DELETE by ID (cancel). History sub-routes: GET `/history`, DELETE `/history/:id`, DELETE `/history`.
- **`routes/folderRoutes.js`** — Folder tree, directory listing, create, delete, rename, move, extract. Every change goes through `folderPolicy` and is refused while a download writes there.
- **`services/folderPolicy.js`** — Protects folders other apps use. Set `KEEP_FOLDERS` and `READ_ONLY_FOLDERS` in `docker-compose.yml`.
- **`services/extractionService.js`** — Runs extractions and remembers them for 10 minutes, so reconnecting pages can catch up.
- **`utils/fileUtils.js`** — All filesystem operations scoped to `BASE_DOWNLOAD_DIR`.
- **`config/config.js`** — Port, base download directory, Redis connection, queue settings (concurrency, retries, backoff delay).

Unfinished downloads are in-memory (and restored from the queue after a restart). Finished downloads are persisted to SQLite at `backend/data/downloads.db` and dropped from memory.

The backend signs users in (`services/authService.js`): authorization code with PKCE and a client secret, sessions in Redis, and only an HttpOnly cookie in the browser. Never send tokens to the frontend. Requests that change something need `requireSameOrigin`, because cookies are shared between ports.

### Frontend (`frontend/src/`)
- **`App.jsx`** — Routes: `/downloads`, `/files?path=...`.
- **`components/AppShell.jsx`** — Navigation (sidebar, or bottom bar on phones). Holds the downloads, extractions and disk space state so it survives page changes; pages read it with `useOutletContext()`.
- **`pages/`** — One component per route.
- **`index.css`** — Design tokens for the light and dark themes, exposed as Tailwind classes (`bg-surface`, `text-muted-foreground`, ...). Use these, never raw colours.
- **`components/ui/`** — Shared controls. Icons come from `lucide-react`; `@/` is an alias for `src/`.
- **`hooks/useDownloads.js`** — Core hook: loads the list, reloads it whenever the live connection reopens, applies server events, provides `startDownload`, `cancelDownload`, `retryDownload`, `removeDownload`.
- **`services/events.js`** — The one SSE connection shared by the whole app: reconnects, heartbeat watchdog.
- **`hooks/useServerEvents.js`** — React hooks for server events and connection status.
- **`services/api.js`** — Centralized axios client. Uses `VITE_API_BASE` env var. All API calls go through here.
- **`components/downloads/`** — Download rows, the Add download dialog and its folder picker.
- **`lib/downloads.js`** — Filters, sorting, search, and formatting of aria2c's figures.
- **`components/files/`** — File rows and the rename and move dialogs. `components/FolderPicker.jsx` is shared with Add download.
- **`components/ActivityTray.jsx`** — Extraction progress, shown over every page.

### API URL Configuration
- **Local dev**: Vite forwards `/api` to `DEV_API_TARGET` (default `http://localhost:5000`).
- **Docker**: Frontend nginx proxies `/api` to backend container — no hardcoded IP needed. Build arg `VITE_API_BASE=/api`.
- **`services/api.js`** reads `import.meta.env.VITE_API_BASE` with fallback to `/api`.

### Docker Setup
- **`docker-compose.yml`** — 3 services: `redis` (redis:7-alpine), `backend` (node:22-alpine + aria2c), `frontend` (nginx:alpine serving built static files)
- Multi-stage builds; backend tests are included in the image (`docker run --rm --network none download_manager-backend node --test`)
- Frontend nginx proxies `/api/*` to `backend:5000` (including SSE with buffering disabled)
- Volumes: `redis_data` (queue persistence), `backend_data` (SQLite), `backend/logs` on the host (logs), host bind mount for `/home/hp_server/media` (download target)
- Backend connects to Redis via `REDIS_HOST=redis` env var

### External Dependency
`aria2c` must be installed on the server and available on PATH (installed via `apk add aria2` in Docker). The backend calls it directly as a child process — no aria2c RPC, just CLI stdout parsing.
