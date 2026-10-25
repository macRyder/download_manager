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

export async function startLogin() {
  const verifier = generateVerifier();
  sessionStorage.setItem('pkce_verifier', verifier);
  const challenge = generateChallenge(verifier);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: REDIRECT_URI,
    scope: 'openid profile email',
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

  window.location.replace('/');
}

export async function refreshAccessToken() {
  const rt = getRefreshToken();
  if (!rt) return null;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: rt,
    client_id: CLIENT_ID,
  });
  try {
    const res = await fetch(`${BASE}/application/o/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      clearAuth();
      return null;
    }
    const data = await res.json();
    if (data.access_token) localStorage.setItem(K.access, data.access_token);
    if (data.refresh_token) localStorage.setItem(K.refresh, data.refresh_token);
    if (data.expires_in) localStorage.setItem(K.expires, String(Date.now() + data.expires_in * 1000));
    return data.access_token;
  } catch {
    return null;
  }
}
