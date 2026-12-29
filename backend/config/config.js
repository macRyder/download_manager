const list = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = {
  PORT: 5000,
  BASE_DOWNLOAD_DIR: '/home/hp_server/media',
  DEFAULT_CONNECTIONS: 4,
  ARIA2C_OPTIONS: {
    maxConnections: 4,
    split: 4,
    minSplitSize: '1M',
    continueDownload: true
  },
  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  queue: {
    concurrency: 3,     // max simultaneous downloads
    retries: 3,          // retry failed downloads up to 3 times
    retryDelay: 5000,    // initial backoff 5s (exponential: 5s, 10s, 20s)
  },
  // OIDC (Authentik) configuration. When OIDC_ISSUER is empty, auth is disabled.
  OIDC_ISSUER: process.env.OIDC_ISSUER || '',
  OIDC_AUDIENCE: process.env.OIDC_AUDIENCE || '',
  OIDC_JWKS_URI: process.env.OIDC_JWKS_URI || '',
  // Comma-separated list of origins allowed for cross-origin requests.
  // Empty = no cross-origin access (same-origin via the nginx proxy works).
  ALLOWED_ORIGINS: list(process.env.ALLOWED_ORIGINS),
  // Folders other apps depend on, relative to BASE_DOWNLOAD_DIR (see folderPolicy.js)
  KEEP_FOLDERS: list(process.env.KEEP_FOLDERS),
  READ_ONLY_FOLDERS: list(process.env.READ_ONLY_FOLDERS),
};
