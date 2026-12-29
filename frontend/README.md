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

The backend handles signing in. It is off in development unless the backend has
`OIDC_ISSUER` set.

## Where things are

| Path | Purpose |
|---|---|
| `src/pages/` | Downloads and Files, one component per address |
| `src/components/AppShell.jsx` | Navigation, and state that outlives a page change |
| `src/components/ui/` | Buttons, fields, dialogs and menus |
| `src/services/events.js` | The one live connection: reconnecting, heartbeat |
| `src/services/api.js` | All requests and error messages |
| `src/auth.js` | Asks for the session and starts signing in |
| `src/index.css` | Colours and fonts for both themes |

## Conventions

- Use the colour names from `index.css` (`bg-surface`, `text-muted-foreground`),
  never raw colours, so both themes keep working.
- Show status with an icon and a word, never by colour alone.
- Make everything you can tap at least 44 px on phones (`min-h-11`).
- Menu items that open a dialog need `opensDialog`, or the dialog loses the focus.
- In dialogs, mark the first field with `data-autofocus` instead of `autoFocus`.
