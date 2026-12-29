// The real routes and service against a stand-in sign-in server.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const express = require('express');
const http = require('http');
const { generateKeyPair, exportJWK, SignJWT } = require('jose');
const { AuthService } = require('../services/authService');
const createAuth = require('../routes/authRoutes');

const PUBLIC = 'https://auth.test';
const APP = 'https://app.test:8443';
const ISSUER = `${PUBLIC}/application/o/dm/`;
const SECRET = 'client-secret';

let keys, otherKeys, idp, app, base, store, idpState, closed;

const listen = (server) => new Promise((ok) => {
  server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`));
});

/** Same behaviour as SessionStore, in memory. */
class MemoryStore {
  constructor() { this.data = new Map(); }
  async get(k) { return this.data.has(k) ? JSON.parse(this.data.get(k)) : null; }
  async set(k, v) { this.data.set(k, JSON.stringify(v)); }
  async replace(k, v) { if (!this.data.has(k)) return false; await this.set(k, v); return true; }
  async take(k) { const v = await this.get(k); this.data.delete(k); return v; }
  async delete(k) { this.data.delete(k); }
}

before(async () => {
  keys = await generateKeyPair('RS256');
  otherKeys = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k', alg: 'RS256' };
  idp = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (req.url === '/jwks') return reply(200, { keys: [jwk] });
    const form = Object.fromEntries(new URLSearchParams(body));
    idpState.requests.push({ path: req.url, form, host: req.headers.host, proto: req.headers['x-forwarded-proto'] });
    if (idpState.down) return reply(503, {});
    if (form.client_secret !== SECRET) return reply(400, { error: 'invalid_client' });
    if (req.url.endsWith('/revoke/')) {
      idpState.refreshTokens.delete(form.token);
      return reply(200, {});
    }
    if (form.grant_type === 'authorization_code') {
      const login = idpState.codes.get(form.code);
      idpState.codes.delete(form.code);
      const challenge = crypto.createHash('sha256').update(form.code_verifier || '').digest('base64url');
      if (!login || login.challenge !== challenge || form.redirect_uri !== login.redirectUri) {
        return reply(400, { error: 'invalid_grant' });
      }
      return reply(200, await issue(login));
    }
    if (!idpState.refreshTokens.has(form.refresh_token)) return reply(400, { error: 'invalid_grant' });
    if (!(form.scope || '').includes('offline_access')) return reply(400, { error: 'invalid_scope' });
    if (idpState.beforeRefresh) await idpState.beforeRefresh();
    idpState.refreshTokens.delete(form.refresh_token);
    reply(200, await issue({}));
  });
  idp.base = await listen(idp);
});
after(() => idp.close());

async function issue({ nonce }) {
  const o = idpState.token;
  const idToken = await new SignJWT({ name: 'Sam', nonce: o.nonce ?? nonce })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setSubject('user-1')
    .setIssuer(o.issuer || ISSUER)
    .setAudience(o.audience || 'cid')
    .setExpirationTime(o.expires || '1h')
    .sign(o.wrongKey ? otherKeys.privateKey : keys.privateKey);
  const refresh = o.noRefresh ? undefined : crypto.randomUUID();
  if (refresh) idpState.refreshTokens.add(refresh);
  return {
    access_token: 'secret-access', id_token: idToken, refresh_token: refresh,
    expires_in: 3600, scope: 'openid profile email offline_access',
  };
}

beforeEach(async () => {
  idpState = { requests: [], codes: new Map(), refreshTokens: new Set(), token: {}, down: false };
  closed = [];
  store = new MemoryStore();
  const logger = { info() {}, warn() {}, error() {} };
  const authService = new AuthService({
    issuer: ISSUER, clientId: 'cid', clientSecret: SECRET, internalUrl: idp.base,
    jwksUri: `${idp.base}/jwks`, appUrl: APP, sessionSecret: 'x'.repeat(40),
  }, store, logger);
  const auth = createAuth({
    authService, appUrl: APP, signInUrl: PUBLIC, logger,
    sseService: { closeSession: (key) => closed.push(key) },
  });
  const server = express();
  server.use('/api/auth', auth.router);
  server.all('/api/data', auth.requireSameOrigin, auth.requireSession, (req, res) => res.json({ ok: true }));
  app = http.createServer(server);
  base = await listen(app);
});
afterEach(() => app.close());

/** A browser: keeps cookies and does not follow redirects. */
function browser() {
  const jar = new Map();
  const request = async (path, { method = 'GET', origin } = {}) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(origin ? { Origin: origin } : {}),
      },
    });
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
      if (value) jar.set(name, value); else jar.delete(name);
      request.lastCookie = line;
    }
    return res;
  };
  return Object.assign(request, { jar });
}

/** Go to the sign-in server and "log in" there. Returns the path it sends the browser back to. */
async function authorize(request, returnTo = '/') {
  const res = await request(`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  const url = new URL(res.headers.get('location'));
  const code = crypto.randomUUID();
  idpState.codes.set(code, {
    challenge: url.searchParams.get('code_challenge'),
    nonce: url.searchParams.get('nonce'),
    redirectUri: url.searchParams.get('redirect_uri'),
  });
  return { url, path: `/api/auth/callback?code=${code}&state=${url.searchParams.get('state')}` };
}

async function signIn(returnTo) {
  const request = browser();
  const { path } = await authorize(request, returnTo);
  const res = await request(path);
  return { request, location: res.headers.get('location') };
}

const signedIn = async (request) => (await request('/api/data')).status === 200;
const sessionEntry = () => [...store.data].find(([k]) => k.startsWith('session:'));

async function expireAccess(changes = {}) {
  const [key, value] = sessionEntry();
  await store.set(key, { ...JSON.parse(value), checkAt: 0, expiresAt: Date.now() - 1000, ...changes });
}

test('a full sign-in works and returns to the page the user was on', async () => {
  const request = browser();
  assert.equal(await signedIn(request), false);
  const { url, path } = await authorize(request, '/files?path=Films');
  assert.equal(url.origin, PUBLIC);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), `${APP}/api/auth/callback`);

  const res = await request(path);
  assert.equal(res.headers.get('location'), `${APP}/files?path=Films`);
  assert.equal(await signedIn(request), true);
  const session = await (await request('/api/auth/session')).json();
  assert.equal(session.authenticated, true);
  assert.equal(session.name, 'Sam');

  // The internal address is used, but under the public name
  const { host, proto, form } = idpState.requests[0];
  assert.deepEqual([host, proto, form.client_secret], ['auth.test', 'https', SECRET]);
});

test('the cookie is protected, and no token reaches the browser or is stored readably', async () => {
  const { request } = await signIn();
  assert.match(request.lastCookie, /^__Host-dm_session=[\w-]{43};/);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(request.lastCookie.includes(part), part);
  assert.ok(!request.lastCookie.includes('Domain'));

  const stored = JSON.stringify([...store.data]);
  const [refreshToken] = idpState.refreshTokens;
  assert.ok(!stored.includes(refreshToken));
  assert.ok(!stored.includes('secret-access'));
  assert.ok(!stored.includes(request.jar.get('__Host-dm_session')));
  const visible = await (await request('/api/auth/session')).text();
  assert.ok(!visible.includes(refreshToken) && !visible.includes(SECRET));
});

test('a sign-in answer is refused if it was changed, reused or started elsewhere', async () => {
  const request = browser();
  const { path } = await authorize(request);
  const failed = `${APP}/?signin=failed`;
  const go = async (r, p) => (await r(p)).headers.get('location');

  assert.equal(await go(request, path.replace(/state=.*/, 'state=forged')), failed);
  assert.equal(await go(request, path.replace(/&state=.*/, '')), failed);
  assert.equal(await go(request, '/api/auth/callback?error=access_denied'), failed);

  const victim = browser(); // someone lured to an attacker's sign-in answer
  await authorize(victim);
  assert.equal(await go(victim, path), failed);
  assert.equal(await signedIn(victim), false);

  const own = await authorize(request);
  assert.equal(await go(request, own.path), `${APP}/`);
  assert.equal(await go(browser(), own.path), failed);
  assert.equal(await go(request, own.path), failed);
});

test('two tabs can sign in at the same time', async () => {
  const request = browser();
  const one = await authorize(request, '/downloads');
  const two = await authorize(request, '/files');
  assert.equal((await request(one.path)).headers.get('location'), `${APP}/downloads`);
  assert.equal((await request(two.path)).headers.get('location'), `${APP}/files`);
  assert.equal([...store.data.keys()].filter((k) => k.startsWith('session:')).length, 1);
});

for (const [name, token] of Object.entries({
  'a wrong signature': { wrongKey: true },
  'another issuer': { issuer: 'https://evil.test/' },
  'another app': { audience: 'other' },
  'a wrong nonce': { nonce: 'other' },
  'an expired date': { expires: '-1h' },
})) {
  test(`an identity with ${name} is refused`, async () => {
    idpState.token = token;
    const { request, location } = await signIn();
    assert.equal(location, `${APP}/?signin=failed`);
    assert.equal(await signedIn(request), false);
  });
}

test('users are never sent to another site after signing in', async () => {
  for (const bad of ['https://evil.test/', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '/api/auth/login']) {
    assert.equal((await signIn(bad)).location, `${APP}/`, bad);
  }
  assert.ok(!(await signIn('/x/..//evil.test')).location.startsWith(`${APP}//`));
});

test('changes are only accepted from the app itself', async () => {
  const { request } = await signIn();
  const post = async (origin) => (await request('/api/data', { method: 'POST', origin })).status;
  assert.equal(await post(APP), 200);
  assert.equal(await post(undefined), 403);
  assert.equal(await post('https://app.test:8444'), 403); // another app on the same host
  assert.equal(await post('https://evil.test'), 403);
  assert.equal((await request('/api/auth/logout', { method: 'POST', origin: 'https://app.test:8444' })).status, 403);
  assert.equal(await signedIn(request), true);
});

test('a session renews itself, once for requests that arrive together', async () => {
  const { request } = await signIn();
  const [first] = idpState.refreshTokens;
  await expireAccess();
  const results = await Promise.all(Array.from({ length: 8 }, () => signedIn(request)));
  assert.ok(results.every(Boolean));
  assert.equal(idpState.requests.filter((r) => r.form.grant_type === 'refresh_token').length, 1);
  assert.ok(!idpState.refreshTokens.has(first));
  await expireAccess();
  assert.equal(await signedIn(request), true); // the new token was kept
});

test('access removed at the sign-in server ends the session', async () => {
  const { request } = await signIn();
  idpState.refreshTokens.clear();
  await expireAccess();
  assert.equal(await signedIn(request), false);
  assert.equal(sessionEntry(), undefined);
});

test('without a refresh token the session ends with the access token', async () => {
  idpState.token = { noRefresh: true };
  const { request } = await signIn();
  assert.equal(await signedIn(request), true);
  await expireAccess();
  assert.equal(await signedIn(request), false);
});

test('a short outage of the sign-in server signs nobody out, a long one blocks access', async () => {
  const { request } = await signIn();
  idpState.down = true;
  await expireAccess();
  assert.equal(await signedIn(request), true);
  await expireAccess({ expiresAt: Date.now() - 2 * 60 * 60 * 1000 });
  assert.equal((await request('/api/data')).status, 503);
  idpState.down = false;
  assert.equal(await signedIn(request), true);
});

test('signing out ends the session everywhere', async () => {
  const { request } = await signIn();
  const stolen = browser();
  stolen.jar.set('__Host-dm_session', request.jar.get('__Host-dm_session'));
  assert.equal(await signedIn(stolen), true);
  assert.equal((await request('/api/auth/logout', { method: 'POST', origin: APP })).status, 200);
  assert.equal(request.jar.has('__Host-dm_session'), false);
  assert.equal(await signedIn(stolen), false);
  assert.equal(idpState.refreshTokens.size, 0);
  assert.equal(closed.length, 1);
});

test('signing out during a renewal does not bring the session back', async () => {
  const { request } = await signIn();
  const other = browser();
  other.jar.set('__Host-dm_session', request.jar.get('__Host-dm_session'));
  await expireAccess();
  idpState.beforeRefresh = async () => {
    idpState.beforeRefresh = null;
    await request('/api/auth/logout', { method: 'POST', origin: APP });
  };
  assert.equal(await signedIn(other), false);
  assert.equal(sessionEntry(), undefined);
  assert.equal(idpState.refreshTokens.size, 0);
});
