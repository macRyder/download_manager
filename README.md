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

1. In Authentik, create a **public** OAuth2/OpenID provider and an application.
   - Redirect address: `http://<your server>:3000/callback`
   - Scopes: `openid`, `profile`, `email` and `offline_access`. Without
     `offline_access` you have to sign in again each time the session expires.
2. Create `.env` next to `docker-compose.yml`:

   ```
   REDIS_PASSWORD=<a long random password>
   AUTHENTIK_URL=<the address you open Authentik at, without a / at the end>
   ```

3. In `docker-compose.yml`, set your own values:

   | Setting | Meaning |
   |---|---|
   | backend volume `/home/hp_server/media` | Where files are saved. The path is also `BASE_DOWNLOAD_DIR` in `backend/config/config.js`. The container writes as user 1000 |
   | `OIDC_AUDIENCE`, `VITE_OIDC_CLIENT_ID` | The client ID of the Authentik provider |
   | `OIDC_JWKS_URI` | Where the backend fetches Authentik's keys. Any address it can reach |
   | `KEEP_FOLDERS` | Folders that cannot be deleted, renamed or moved |
   | `READ_ONLY_FOLDERS` | Folders in which nothing can be changed or added |

4. Start it, then open `http://<your server>:3000`:

   ```bash
   docker compose up -d --build
   ```

**If other apps use folders inside the download folder,** list them in
`KEEP_FOLDERS` or `READ_ONLY_FOLDERS`. Deleting in this app is permanent.

People already signed in to Authentik go straight in. If this app is opened over
`https`, `AUTHENTIK_URL` must be `https` too. After changing it, run
`docker compose up -d --build`.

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
- Over plain HTTP, sign-in tokens cross your network unencrypted. Use HTTPS if you
  do not trust everyone on it.
- Only `.zip` archives show how far extraction is.
- Restarting during an extraction leaves a partly filled folder. Delete it and
  extract again.

## Development

See [backend/README.md](backend/README.md) for the API and tests, and
[frontend/README.md](frontend/README.md) for the web app.

## License

MIT
