// OIDC + PKCE authentication helpers (Authentik)
import { sha256 } from 'js-sha256';

const BASE = import.meta.env.VITE_OIDC_BASE || '';
const CLIENT_ID = import.meta.env.VITE_OIDC_CLIENT_ID || '';
const AUTH_ENABLED = import.meta.env.VITE_AUTH_ENABLED === 'true';
const REDIRECT_URI = `${window.location.origin}/callback`;

const K = {
  access: 'dm_access_token',
  refresh: 'dm_refresh_token',
  id: 'dm_id_token',
  expires: 'dm_expires_at',
};

export const isAuthEnabled = () => AUTH_ENABLED;
export const getAccessToken = () => localStorage.getItem(K.access);
export const getRefreshToken = () => localStorage.getItem(K.refresh);
export const isAuthenticated = () => !!getAccessToken();

export function clearAuth() {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
}

// --- PKCE primitives (pure JS so they work over plain HTTP) ---
function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateVerifier() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return base64UrlEncode(a);
}

function generateChallenge(verifier) {
  // code_challenge = BASE64URL(SHA256(code_verifier))
  return base64UrlEncode(sha256.array(verifier));
}

const SIGNED_OUT = 'dm_signed_out';
const AUTO_TRIED = 'dm_auto_login';

/**
 * Whether to go to the sign-in server without asking. Not after signing out, and
 * only once until a sign-in succeeds, so a failing one cannot loop.
 */
export const canSignInAutomatically = () =>
  !sessionStorage.getItem(SIGNED_OUT) && !sessionStorage.getItem(AUTO_TRIED);

/** False if the sign-in server does not answer, for example without the VPN. */
async function isServerReachable() {
  try {
    await fetch(`${BASE}/-/health/live/`, {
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
export async function startLogin() {
  if (!await isServerReachable()) {
    throw new Error(`Could not reach the sign-in server (${new URL(BASE).host}). `
      + 'If it is on a private network such as Tailscale, check that you are connected.');
  }
  sessionStorage.setItem(AUTO_TRIED, '1');
  sessionStorage.removeItem(SIGNED_OUT);
  const { pathname, search } = window.location;
  sessionStorage.setItem('dm_return_to', pathname === '/callback' ? '/' : pathname + search);
  const verifier = generateVerifier();
  sessionStorage.setItem('pkce_verifier', verifier);
  const challenge = generateChallenge(verifier);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT_URI,
    // offline_access is what makes Authentik issue a refresh token. It is ignored
    // if not enabled for this app; the user then signs in again on expiry.
    scope: 'openid profile email offline_access',
  });
  window.location.assign(`${BASE}/application/o/authorize/?${params.toString()}`);
}

export async function handleCallback() {
  const code = new URLSearchParams(window.location.search).get('code');
  const verifier = sessionStorage.getItem('pkce_verifier');
  if (!code || !verifier) throw new Error('Missing code or verifier');
  sessionStorage.removeItem('pkce_verifier');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
  });
  const res = await fetch(`${BASE}/application/o/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) throw new Error('Token exchange failed');
  const data = await res.json();

  if (data.access_token) localStorage.setItem(K.access, data.access_token);
  if (data.refresh_token) localStorage.setItem(K.refresh, data.refresh_token);
  if (data.id_token) localStorage.setItem(K.id, data.id_token);
  if (data.expires_in) localStorage.setItem(K.expires, String(Date.now() + data.expires_in * 1000));

  sessionStorage.removeItem(AUTO_TRIED);
  // Back to the page the user was on
  const returnTo = sessionStorage.getItem('dm_return_to') || '/';
  sessionStorage.removeItem('dm_return_to');
  window.location.replace(returnTo);
}

const SESSION_END = 'dm:session-end';

/** Forget the session and tell the app to show the sign-in page. */
function endSession(reason) {
  clearAuth();
  window.dispatchEvent(new CustomEvent(SESSION_END, { detail: reason }));
}

/** Signs out of this app only; the Authentik session itself stays open. */
export function signOut() {
  sessionStorage.setItem(SIGNED_OUT, '1');
  endSession('signedOut');
}

/** Calls listener with 'expired' or 'signedOut'. */
export function onSessionEnd(listener) {
  const handle = (e) => listener(e.detail);
  window.addEventListener(SESSION_END, handle);
  return () => window.removeEventListener(SESSION_END, handle);
}

async function requestNewToken(rejectedToken) {
  // Another tab may already have renewed the session
  const current = getAccessToken();
  if (current && current !== rejectedToken) return current;

  const rt = getRefreshToken();
  if (!rt) {
    endSession('expired');
    return null;
  }

  const res = await fetch(`${BASE}/application/o/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: rt,
      client_id: CLIENT_ID,
    }).toString(),
  });
  if (res.status === 400 || res.status === 401) {
    if (getRefreshToken() !== rt) return getAccessToken(); // another tab won the race
    endSession('expired');
    return null;
  }
  // Sign-in server unavailable: keep the session so a later attempt can succeed
  if (!res.ok) throw new Error('Could not renew the session');

  const data = await res.json();
  localStorage.setItem(K.access, data.access_token);
  if (data.refresh_token) localStorage.setItem(K.refresh, data.refresh_token);
  if (data.expires_in) localStorage.setItem(K.expires, String(Date.now() + data.expires_in * 1000));
  return data.access_token;
}

let refreshing = null;

/**
 * Get a new access token after the server rejected one. Simultaneous callers
 * share one request. Returns null once the session is over (the user is sent to
 * sign-in); throws if the sign-in server cannot be reached.
 */
export function refreshAccessToken(rejectedToken) {
  refreshing = refreshing || requestNewToken(rejectedToken).finally(() => {
    refreshing = null;
  });
  return refreshing;
}
