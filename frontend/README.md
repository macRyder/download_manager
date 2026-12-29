# Frontend

React 19 and Vite, with Tailwind CSS, Radix (dialogs and menus), React Router and
Lucide icons.

```bash
npm install
npm run dev      # needs a running backend, see below
npm run lint
npm run build
```

The development server passes `/api` to `http://localhost:5000`. For a backend
elsewhere, set `DEV_API_TARGET`:

```bash
DEV_API_TARGET=http://192.0.2.10:5000 npm run dev
```

Sign-in is off in development unless you set `VITE_AUTH_ENABLED=true`,
`VITE_OIDC_BASE` and `VITE_OIDC_CLIENT_ID`. Then Authentik must also allow
`http://localhost:5173/callback` as a redirect address. In production these are build
arguments in `docker-compose.yml`, so changing them needs a rebuild.

## Where things are

| Path | Purpose |
|---|---|
| `src/pages/` | Downloads and Files, one component per address |
| `src/components/AppShell.jsx` | Navigation, and state that outlives a page change |
| `src/components/ui/` | Buttons, fields, dialogs and menus |
| `src/services/events.js` | The one live connection: tickets, reconnecting, heartbeat |
| `src/services/api.js` | All requests, token renewal and error messages |
| `src/auth.js` | Sign-in with Authentik |
| `src/index.css` | Colours and fonts for both themes |

## Conventions

- Use the colour names from `index.css` (`bg-surface`, `text-muted-foreground`),
  never raw colours, so both themes keep working.
- Show status with an icon and a word, never by colour alone.
- Make everything you can tap at least 44 px on phones (`min-h-11`).
- Menu items that open a dialog need `opensDialog`, or the dialog loses the focus.
- In dialogs, mark the first field with `data-autofocus` instead of `autoFocus`.
