const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');

const { jwtVerify, createRemoteJWKSet } = require('jose');
const config = require('./config/config.js');
const Logger = require('./services/logger.js');
const DatabaseService = require('./services/database.js');
const TicketService = require('./services/ticketService.js');
const SSEService = require('./services/sseService.js');
const QueueService = require('./services/queueService.js');
const DownloadManager = require('./services/downloadManager.js');
const FolderPolicy = require('./services/folderPolicy.js');
const ExtractionService = require('./services/extractionService.js');
const createFolderRoutes = require('./routes/folderRoutes.js');
const createDownloadRoutes = require('./routes/downloadRoutes.js');

const app = express();

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// CORS: only configured origins are allowed; same-origin (via nginx) needs none.
app.use(cors({
  origin: config.ALLOWED_ORIGINS.length ? config.ALLOWED_ORIGINS : false,
}));

// OIDC (Authentik) access-token validation. Disabled when OIDC_ISSUER is unset
// (local development only).
const jwks = config.OIDC_JWKS_URI
  ? createRemoteJWKSet(new URL(config.OIDC_JWKS_URI))
  : null;

async function auth(req, res, next) {
  if (!config.OIDC_ISSUER) return next();
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    await jwtVerify(token, jwks, {
      issuer: config.OIDC_ISSUER,
      audience: config.OIDC_AUDIENCE,
    });
    next();
  } catch (err) {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

app.use(bodyParser.json());

// Initialize services
const logDir = path.join(__dirname, 'logs');
const logger = new Logger(logDir);

const dbPath = path.join(__dirname, 'data', 'downloads.db');
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
const databaseService = new DatabaseService(dbPath);

const folderPolicy = new FolderPolicy(config.BASE_DOWNLOAD_DIR, {
  keep: config.KEEP_FOLDERS,
  readOnly: config.READ_ONLY_FOLDERS,
});

const sseService = new SSEService(logger);
const downloadManager = new DownloadManager(
  config.BASE_DOWNLOAD_DIR,
  sseService,
  config,
  databaseService,
  logger,
  folderPolicy
);

// Initialize queue — worker calls downloadManager.processDownload()
const queueService = new QueueService(
  config,
  {
    onProcess: (job) => downloadManager.processDownload(job),
    onRetrying: (job, err) => downloadManager.onDownloadRetrying(job, err),
    onFailed: (job, err) => downloadManager.onDownloadFailed(job, err),
  },
  logger
);
downloadManager.setQueueService(queueService);
downloadManager.restoreQueued().catch((err) => {
  logger.error('Failed to restore queued downloads', { error: err.message });
});

// SSE — clients first get a ticket (normal auth), then open the stream with it,
// because EventSource cannot set headers.
const ticketService = new TicketService();
app.post('/api/events/ticket', auth, (req, res) => {
  res.json({ ticket: ticketService.issue() });
});
app.get('/api/events', (req, res) => {
  if (!ticketService.redeem(req.query.ticket)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  sseService.addClient(req, res);
});

// Free and total space of the disk downloads are saved to
app.get('/api/storage', auth, async (req, res) => {
  try {
    const { bavail, blocks, bsize } = await fs.promises.statfs(config.BASE_DOWNLOAD_DIR);
    res.json({ free: bavail * bsize, total: blocks * bsize });
  } catch (err) {
    logger.error('Failed to read disk space', { error: err.message });
    res.status(500).json({ error: 'Could not read disk space' });
  }
});

// Routes
app.use('/api/folders', auth, createFolderRoutes(config.BASE_DOWNLOAD_DIR, {
  sseService,
  downloadManager,
  folderPolicy,
  extractionService: new ExtractionService(config.BASE_DOWNLOAD_DIR, sseService, logger),
}));
app.use('/api/download', auth, createDownloadRoutes(downloadManager));

// Health check (minimal, open for monitoring)
app.get('/api/health', async (req, res) => {
  const queueStatus = await downloadManager.getQueueStatus();
  res.json({
    status: 'ok',
    activeDownloads: downloadManager.getDownloadCount(),
    connectedClients: sseService.getClientCount(),
    database: databaseService.getStats(),
    queue: queueStatus,
  });
});

// Graceful shutdown
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  logger.info('Server shutting down');
  try {
    await downloadManager.shutdown();
    await queueService.close();
    databaseService.close();
    logger.close();
  } catch (err) {
    console.error('Error during shutdown:', err);
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown); // sent by `docker stop`

// Start server
app.listen(config.PORT, '0.0.0.0', () => {
  logger.info('Server started', { port: config.PORT, downloadDir: config.BASE_DOWNLOAD_DIR });
  console.log(`Download Manager running on port ${config.PORT}`);
  console.log(`SSE endpoint: /api/events`);
  console.log(`Database: ${dbPath}`);
  console.log(`Logs: ${logDir}`);
  console.log(`Queue: concurrency=${config.queue.concurrency}, retries=${config.queue.retries}`);
  console.log(`Base download directory: ${config.BASE_DOWNLOAD_DIR}`);
  console.log(`Auth: ${config.OIDC_ISSUER ? 'OIDC (Authentik)' : 'DISABLED'}`);
});
