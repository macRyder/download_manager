const crypto = require('crypto');
const http = require('http');
const https = require('https');
const { jwtVerify, createRemoteJWKSet } = require('jose');

const SCOPES = 'openid profile email offline_access';
const LOGIN_TTL = 10 * 60; // seconds to complete a sign-in
const SESSION_TTL = 30 * 24 * 60 * 60; // seconds a session lasts without being used
const OUTAGE_GRACE = 60 * 60 * 1000; // keep sessions this long if Authentik is down
const RETRY_AFTER_OUTAGE = 60 * 1000;

const randomToken = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('base64url');

/** The sign-in server could not be asked; says nothing about the session itself. */
class AuthUnavailableError extends Error {}

/**
 * Signs users in with Authentik (OpenID Connect, authorization code with PKCE and
 * a client secret) and keeps their sessions on the server. The browser only gets a
 * random session id in a cookie; Redis stores its hash, and tokens encrypted.
 */
class AuthService {
  constructor(config, store, logger) {
    this.config = config;
    this.store = store;
    this.logger = logger;
    this.refreshing = new Map(); // session key -> renewal in progress

    const publicUrl = new URL(config.issuer);
    this.publicOrigin = publicUrl.origin;
    this.internalOrigin = config.internalUrl || publicUrl.origin;
    this.redirectUri = `${config.appUrl}/api/auth/callback`;
    this.encryptionKey = crypto.hkdfSync('sha256', config.sessionSecret, '', 'dm-session-tokens', 32);
    this.jwks = createRemoteJWKSet(new URL(config.jwksUri));
  }

  // --- Signing in -----------------------------------------------------------

  /**
   * Begin a sign-in. `browserId` ties it to this browser, so a sign-in started
   * elsewhere cannot be completed here. Returns the address to send the user to.
   */
  async startLogin(returnTo, browserId) {
    const state = randomToken();
    const nonce = randomToken();
    const verifier = randomToken();
    await this.store.set(`login:${sha256(state)}`, {
      nonce,
      verifier,
      browser: sha256(browserId),
      returnTo: this._safeReturnTo(returnTo),
    }, LOGIN_TTL);

    const url = new URL('/application/o/authorize/', this.publicOrigin);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: this.redirectUri,
      scope: SCOPES,
      state,
      nonce,
      code_challenge: sha256(verifier),
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }

  /** Complete a sign-in. Returns the new session id and where to go. Throws if anything is off. */
  async finishLogin({ code, state, browserId }) {
    if (typeof code !== 'string' || typeof state !== 'string' || !browserId) {
      throw new Error('Incomplete sign-in response');
    }
    const login = await this.store.take(`login:${sha256(state)}`);
    if (!login) throw new Error('Unknown, expired or already used sign-in');
    if (login.browser !== sha256(browserId)) throw new Error('Sign-in was started in another browser');

    const tokens = await this._requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      code_verifier: login.verifier,
    });
    const { payload } = await jwtVerify(tokens.id_token, this.jwks, {
      issuer: this.config.issuer,
      audience: this.config.clientId,
      algorithms: ['RS256', 'ES256'],
      requiredClaims: ['sub', 'exp'],
    });
    if (payload.nonce !== login.nonce) throw new Error('Sign-in answer does not belong to this request');

    const sessionId = randomToken();
    const key = this.sessionKey(sessionId);
    await this.store.set(key, {
      user: { id: payload.sub, name: payload.name || payload.preferred_username || '' },
      refreshToken: this._encrypt(tokens.refresh_token, key),
      scope: tokens.scope || SCOPES, // what was granted; renewing has to name it again
      ...this._expiry(tokens),
    }, SESSION_TTL);
    return { sessionId, returnTo: login.returnTo, maxAge: SESSION_TTL };
  }

  // --- Using a session ------------------------------------------------------

  sessionKey(sessionId) {
    return `session:${sha256(sessionId)}`;
  }

  /**
   * The session, or null if there is none. Asks Authentik again whenever the access
   * token has run out, so access removed there ends the session here.
   */
  async getSession(sessionId) {
    if (!sessionId) return null;
    const key = this.sessionKey(sessionId);
    const session = await this.store.get(key);
    if (!session || Date.now() < session.checkAt) return session || null;

    // Requests arriving together share one renewal: a refresh token works only once
    if (!this.refreshing.has(key)) {
      this.refreshing.set(key, this._renew(key).finally(() => this.refreshing.delete(key)));
    }
    return this.refreshing.get(key);
  }

  async _renew(key) {
    const session = await this.store.get(key);
    if (!session || Date.now() < session.checkAt) return session || null;

    const refreshToken = this._decrypt(session.refreshToken, key);
    if (!refreshToken) {
      await this.store.delete(key);
      return null;
    }

    let tokens;
    try {
      tokens = await this._requestTokens({
        grant_type: 'refresh_token', refresh_token: refreshToken, scope: session.scope,
      });
    } catch (err) {
      if (!(err instanceof AuthUnavailableError)) {
        this.logger.info('Session ended by the sign-in server', { reason: err.message });
        await this.store.delete(key);
        return null;
      }
      if (Date.now() > session.expiresAt + OUTAGE_GRACE) throw err;
      const waiting = { ...session, checkAt: Date.now() + RETRY_AFTER_OUTAGE };
      return (await this.store.replace(key, waiting, SESSION_TTL)) ? waiting : null;
    }

    const renewed = {
      ...session,
      refreshToken: tokens.refresh_token ? this._encrypt(tokens.refresh_token, key) : session.refreshToken,
      ...this._expiry(tokens),
    };
    if (await this.store.replace(key, renewed, SESSION_TTL)) return renewed;
    await this._revoke(tokens.refresh_token || refreshToken); // signed out meanwhile
    return null;
  }

  /** End the session here and at Authentik. */
  async logout(sessionId) {
    if (!sessionId) return;
    const key = this.sessionKey(sessionId);
    const session = await this.store.take(key);
    if (session) await this._revoke(this._decrypt(session.refreshToken, key));
  }

  // --- Helpers --------------------------------------------------------------

  /** Only paths inside this app, so a link cannot send users to another site. */
  _safeReturnTo(value) {
    try {
      const url = new URL(typeof value === 'string' ? value : '/', this.config.appUrl);
      if (url.origin !== new URL(this.config.appUrl).origin || url.pathname.startsWith('/api/')) return '/';
      return url.pathname.replace(/^\/{2,}/, '/') + url.search;
    } catch {
      return '/';
    }
  }

  _expiry(tokens) {
    const lifetime = Math.max(Number(tokens.expires_in) || 300, 1) * 1000;
    const expiresAt = Date.now() + lifetime;
    return { expiresAt, checkAt: expiresAt - Math.min(30000, lifetime / 2) };
  }

  _encrypt(text, context) {
    if (!text) return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(this.encryptionKey), iv);
    cipher.setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
  }

  /** null if it cannot be read, for example after SESSION_SECRET changed. */
  _decrypt(value, context) {
    if (!value) return null;
    try {
      const raw = Buffer.from(value, 'base64url');
      const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(this.encryptionKey), raw.subarray(0, 12));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }

  async _requestTokens(params) {
    const { status, body } = await this._post('/application/o/token/', params);
    if (status >= 500 || status === 429) throw new AuthUnavailableError(`Sign-in server answered ${status}`);
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new AuthUnavailableError('Sign-in server sent an unreadable answer');
    }
    if (status !== 200) throw new Error(`Sign-in server refused: ${data.error || status}`);
    return data;
  }

  async _revoke(token) {
    if (!token) return;
    try {
      await this._post('/application/o/revoke/', { token, token_type_hint: 'refresh_token' });
    } catch (err) {
      this.logger.warn('Could not revoke a token', { error: err.message });
    }
  }

  /**
   * Ask Authentik from the server. It may be reached at an internal address, but has
   * to be told its public name: that name becomes the issuer of the tokens. (fetch
   * does not allow setting Host.)
   */
  _post(path, params) {
    const target = new URL(path, this.internalOrigin);
    const publicUrl = new URL(this.publicOrigin);
    const body = new URLSearchParams({
      ...params,
      client_id: this.config.clientId,
      ...(this.config.clientSecret ? { client_secret: this.config.clientSecret } : {}),
    }).toString();
    return new Promise((resolve, reject) => {
      const request = (target.protocol === 'https:' ? https : http).request(target, {
        method: 'POST',
        timeout: 10000,
        headers: {
          Host: publicUrl.host,
          'X-Forwarded-Proto': publicUrl.protocol.replace(':', ''),
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
      }, (response) => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => { data += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, body: data }));
        response.on('error', (err) => reject(new AuthUnavailableError(err.message)));
      });
      request.on('timeout', () => request.destroy(new Error('Timed out')));
      request.on('error', (err) => reject(new AuthUnavailableError(err.message)));
      request.end(body);
    });
  }
}

module.exports = { AuthService, AuthUnavailableError };
