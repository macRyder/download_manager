# Backend

Express API that queues downloads in Redis (BullMQ), runs `aria2c` for each one and
reports progress as server-sent events. Finished downloads are kept in SQLite.

## Running it

Needs Node 22, Redis, and `aria2c` and `tar` on the `PATH`.

```bash
npm install
npm run start:dev   # port 5000, restarts on changes
npm test            # needs aria2c and tar; only uses temporary folders
```

Without Node on the machine, run the tests in Docker:

```bash
docker compose build backend
docker run --rm --network none download_manager-backend node --test
```

Settings are in `config/config.js`; the environment variables it reads are:
`REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `OIDC_ISSUER`, `OIDC_AUDIENCE`,
`OIDC_JWKS_URI`, `ALLOWED_ORIGINS`, `KEEP_FOLDERS`, `READ_ONLY_FOLDERS`.

## API

Every request needs `Authorization: Bearer <access token>`, except `/api/health` and
opening the event stream. Errors are returned as `{ "error": "message" }`. Paths are
relative to the download folder.

### Downloads

| Request | Body | Does |
|---|---|---|
| `GET /api/download` | | Unfinished downloads and the 100 last finished, newest first |
| `POST /api/download` | `url`, `folder?`, `connections?` (1-16), `name?` | Adds a download |
| `DELETE /api/download/:id` | | Cancels it and deletes its partial file |
| `POST /api/download/:id/retry` | | Queues a failed download again |
| `GET /api/download/history` | `?limit=&offset=` | Finished downloads |
| `DELETE /api/download/history/:id` | | Removes one from the list; the file stays |
| `DELETE /api/download/history` | | Clears the list; the files stay |

Status is one of `queued`, `downloading`, `retrying`, `completed`, `failed`,
`cancelled`.

### Files

| Request | Body | Does |
|---|---|---|
| `GET /api/folders/list?path=` | | Files and folders with size, date and `isProtected` |
| `GET /api/folders?path=` | | Folders only |
| `POST /api/folders` | `folderName`, `parentPath?` | Creates a folder |
| `POST /api/folders/rename` | `itemPath`, `newName` | Renames |
| `POST /api/folders/move` | `sourcePath`, `destinationPath` | Moves |
| `DELETE /api/folders/item` | `itemPath` | Deletes permanently, with everything inside |
| `POST /api/folders/extract` | `itemPath` | Extracts into a new folder next to the archive |
| `GET /api/folders/extractions` | | Running extractions, and those that ended in the last 10 minutes |

### Other

| Request | Does |
|---|---|
| `GET /api/storage` | Free and total disk space in bytes |
| `GET /api/health` | Counts of downloads, queued jobs and connected pages |
| `POST /api/events/ticket` | A ticket for the event stream, valid once and for 30 seconds |
| `GET /api/events?ticket=` | The event stream |

`EventSource` cannot send headers, and a token in the address would end up in web
server logs. That is what the ticket is for. Get a new one for every connection.

### Events

| `type` | Data |
|---|---|
| `download_queued`, `download_started`, `download_complete` | `download`. Complete also means failed: check its `status` |
| `download_progress` | `id`, `name`, `filename`, `progress`, `speed`, `eta`, `downloaded`, `total` |
| `download_retrying` | `id`, `error`, `attempt`, `maxAttempts` |
| `download_cancelled`, `download_removed` | `id` |
| `history_cleared`, `files_changed` | |
| `extraction_started`, `extraction_progress`, `extraction_complete`, `extraction_failed` | `extraction` |
| `heartbeat` | Every 20 seconds |

## Where things are

| File | Purpose |
|---|---|
| `services/downloadManager.js` | Runs `aria2c`, follows its output, cancels, retries |
| `services/queueService.js` | The Redis queue: 3 downloads at once, 3 attempts each |
| `services/extractionService.js` | Runs and remembers extractions |
| `services/folderPolicy.js` | Protects folders other apps use |
| `services/database.js` | Finished downloads |
| `utils/fileUtils.js` | File operations, limited to the download folder |
| `logs/` | `app.log`, `downloads.log`, `sse.log` |
