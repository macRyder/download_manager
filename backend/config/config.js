const list = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

const auth = {
  // Authentik's address as browsers see it. Empty turns sign-in off: development only.
  issuer: process.env.OIDC_ISSUER || '',
  clientId: process.env.OIDC_CLIENT_ID || '',
  clientSecret: process.env.OIDC_CLIENT_SECRET || '',
  // Where this server reaches Authentik, if that differs from the public address
  internalUrl: process.env.OIDC_INTERNAL_URL || '',
  jwksUri: process.env.OIDC_JWKS_URI || '',
  // This app's own address, without a / at the end
  appUrl: (process.env.APP_URL || '').replace(/\/+$/, ''),
  // Encrypts the tokens kept in sessions. Changing it signs everyone out.
  sessionSecret: process.env.SESSION_SECRET || '',
};

if (auth.issuer) {
  const missing = Object.entries({
    OIDC_CLIENT_ID: auth.clientId,
    OIDC_JWKS_URI: auth.jwksUri,
    APP_URL: auth.appUrl,
    SESSION_SECRET: auth.sessionSecret,
  }).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) throw new Error(`Sign-in is on, but these settings are missing: ${missing.join(', ')}`);
  if (auth.sessionSecret.length < 32) throw new Error('SESSION_SECRET must have at least 32 characters');
  if (auth.appUrl !== new URL(auth.appUrl).origin) throw new Error('APP_URL must be only an address, such as https://example.com:8443');
}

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
  auth,
  // Comma-separated list of origins allowed for cross-origin requests.
  // Empty = no cross-origin access (same-origin via the nginx proxy works).
  ALLOWED_ORIGINS: list(process.env.ALLOWED_ORIGINS),
  // Folders other apps depend on, relative to BASE_DOWNLOAD_DIR (see folderPolicy.js)
  KEEP_FOLDERS: list(process.env.KEEP_FOLDERS),
  READ_ONLY_FOLDERS: list(process.env.READ_ONLY_FOLDERS),
};
