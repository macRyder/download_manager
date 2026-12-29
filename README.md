# Download Manager

A web app that downloads files to your server. Paste a link, choose a folder, and
the server does the rest, even after you close the browser.

- **Downloads:** live progress, speed and time left; several connections per file;
  automatic retries; search and filters. Interrupted downloads resume after a restart.
- **Files:** browse, rename, move, delete and extract archives (`.zip`, `.tar`,
  `.tar.gz`, `.tgz`, `.tar.bz2`, `.gz`).
- **Works on phones and computers,** with light and dark themes.
- **Sign-in** through [Authentik](https://goauthentik.io) (OpenID Connect).

## How it works

| Part | What it does |
|---|---|
| `frontend/` | React app, served by nginx, which also passes `/api` to the backend |
| `backend/` | Express API. Runs `aria2c` for each download |
| Redis | Queue of waiting downloads (3 run at a time) |
| SQLite | History of finished downloads |

## Setup

You need Docker with Compose, and an Authentik OAuth2/OpenID provider.

1. In Authentik, create a **confidential** OAuth2/OpenID provider and an application.
   - Redirect address: `<APP_URL>/api/auth/callback`
   - Grant types: authorization code and refresh token
   - Scopes: `openid`, `profile`, `email` and `offline_access`. Without
     `offline_access` you have to sign in again whenever the access token expires.
   - Bind the application to the users who may use it. Without a binding, everyone
     in Authentik can.
2. Create `.env` next to `docker-compose.yml`, readable only by you (`chmod 600 .env`):

   ```
   REDIS_PASSWORD=<openssl rand -hex 32>
   SESSION_SECRET=<openssl rand -hex 32>
   AUTHENTIK_URL=<the address you open Authentik at>
   APP_URL=<the address you open this app at, for example https://files.example.com>
   OIDC_CLIENT_SECRET=<from the Authentik provider>
   ```

   Write both addresses without a `/` at the end, and use `https` for both. All five
   are required.

3. In `docker-compose.yml`, set your own values:

   | Setting | Meaning |
   |---|---|
   | backend volume `/home/hp_server/media` | Where files are saved. The path is also `BASE_DOWNLOAD_DIR` in `backend/config/config.js`. The container writes as user 1000 |
   | `OIDC_ISSUER` | The provider's issuer. Its path contains the application's slug |
   | `OIDC_CLIENT_ID` | From the Authentik provider |
   | `OIDC_INTERNAL_URL`, `OIDC_JWKS_URI` | Where the backend reaches Authentik. Can be an address on your own network |
   | `KEEP_FOLDERS` | Folders that cannot be deleted, renamed or moved |
   | `READ_ONLY_FOLDERS` | Folders in which nothing can be changed or added |

4. Start it, then open `APP_URL`:

   ```bash
   docker compose up -d --build
   ```

**If other apps use folders inside the download folder,** list them in
`KEEP_FOLDERS` or `READ_ONLY_FOLDERS`. Deleting in this app is permanent.

### How signing in works

The backend signs you in with Authentik, using a client secret and PKCE, and keeps the
session in Redis for up to 30 days after you last used it. Your browser only gets a
cookie that scripts cannot read. If you are already signed in to Authentik, the app
opens directly.

When access is removed in Authentik, the session here ends within the lifetime of an
access token (an hour by default). Opening the app at any address other than `APP_URL`
sends you to `APP_URL`, because the cookie only works there.

If `OIDC_ISSUER` is empty, the backend accepts anyone. Only do that for local
development.

## Updating

```bash
git pull
docker compose up -d --build
```

Running downloads stop during the restart and resume within about a minute.

## Good to know

- Only `http` and `https` links to public addresses are accepted. Addresses on your
  own network are refused.
- The app itself speaks plain HTTP on port 3000. Put something in front of it that
  provides HTTPS, such as Caddy or `tailscale serve`.
- Only `.zip` archives show how far extraction is.
- Restarting during an extraction leaves a partly filled folder. Delete it and
  extract again.

## Development

See [backend/README.md](backend/README.md) for the API and tests, and
[frontend/README.md](frontend/README.md) for the web app.

## License

MIT
