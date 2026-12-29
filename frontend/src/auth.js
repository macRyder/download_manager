/**
 * Signing in happens on the server (see backend/services/authService.js). The
 * browser only holds a session cookie that scripts cannot read, so this file just
 * asks whether there is a session and sends the user to the sign-in address.
 */
const API_BASE = import.meta.env.VITE_API_BASE || '/api';
const SIGNED_OUT = 'dm_signed_out';
const AUTO_TRIED = 'dm_auto_login';
const SESSION_END = 'dm:session-end';

// Tokens that older versions kept in the browser
['dm_access_token', 'dm_refresh_token', 'dm_id_token', 'dm_expires_at'].forEach((key) =>
  localStorage.removeItem(key));

let authEnabled = false;
export const isAuthEnabled = () => authEnabled;

/** { authenticated, authEnabled, appUrl, signInUrl }. Throws if the server cannot say. */
export async function loadSession() {
  const res = await fetch(`${API_BASE}/auth/session`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not check the session');
  const session = await res.json();
  authEnabled = session.authEnabled;
  if (session.authenticated) sessionStorage.removeItem(AUTO_TRIED);
  return session;
}

/**
 * Whether to go to the sign-in server without asking. Not after signing out, and
 * only once until a sign-in succeeds, so a failing one cannot loop.
 */
export const canSignInAutomatically = () =>
  !sessionStorage.getItem(SIGNED_OUT) && !sessionStorage.getItem(AUTO_TRIED);

/** False if an address does not answer, for example without the VPN. */
async function isReachable(url) {
  try {
    await fetch(url, {
      mode: 'no-cors', // only whether it answers matters
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    return true;
  } catch {
    return false;
  }
}

/** Goes to the sign-in page. Throws if the sign-in server cannot be reached. */
export async function startLogin({ appUrl, signInUrl }) {
  if (!await isReachable(`${signInUrl}/-/health/live/`)) {
    throw new Error(`Could not reach the sign-in server (${new URL(signInUrl).host}). `
      + 'If it is on a private network such as Tailscale, check that you are connected.');
  }
  sessionStorage.setItem(AUTO_TRIED, '1');
  sessionStorage.removeItem(SIGNED_OUT);
  const { pathname, search } = window.location;
  // Always the app's own address: the session cookie does not work on any other
  window.location.assign(
    `${appUrl}/api/auth/login?${new URLSearchParams({ returnTo: pathname + search })}`);
}

/** Tell the app to show the sign-in page. */
export function endSession(reason) {
  window.dispatchEvent(new CustomEvent(SESSION_END, { detail: reason }));
}

/** Signs out of this app only; the Authentik session itself stays open. */
export async function signOut() {
  const res = await fetch(`${API_BASE}/auth/logout`, { method: 'POST' });
  if (!res.ok) throw new Error('Could not sign out. Try again in a moment.');
  sessionStorage.setItem(SIGNED_OUT, '1');
  endSession('signedOut');
}

/** Calls listener with 'expired' or 'signedOut'. */
export function onSessionEnd(listener) {
  const handle = (e) => listener(e.detail);
  window.addEventListener(SESSION_END, handle);
  return () => window.removeEventListener(SESSION_END, handle);
}
