const express = require('express');
const crypto = require('crypto');
const { AuthUnavailableError } = require('../services/authService');

function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

/**
 * Sign-in routes and the checks for all other routes. Without an authService
 * (local development only) everyone is let in.
 */
function createAuth({ authService, appUrl, signInUrl, sseService, logger }) {
  const router = express.Router();

  if (!authService) {
    router.get('/session', (req, res) => res.json({ authEnabled: false, authenticated: true }));
    const pass = (req, res, next) => next();
    return { router, requireSession: pass, requireSameOrigin: pass };
  }

  const secure = appUrl.startsWith('https:');
  // The __Host- prefix makes browsers insist on Secure and on this exact host
  const SESSION = secure ? '__Host-dm_session' : 'dm_session';
  const BROWSER = secure ? '__Host-dm_browser' : 'dm_browser';
  // Lax, not Strict: the browser must send them when it returns from Authentik
  const cookie = { httpOnly: true, secure, sameSite: 'lax', path: '/' };

  async function requireSession(req, res, next) {
    try {
      const id = readCookie(req, SESSION);
      req.session = await authService.getSession(id);
      if (!req.session) return res.status(401).json({ error: 'Unauthorized' });
      req.sessionKey = authService.sessionKey(id);
      next();
    } catch (err) {
      logger.error('Could not check a session', { error: err.message });
      res.status(503).json({ error: 'Could not check your sign-in. Try again in a moment.' });
    }
  }

  /**
   * Only this app's own pages may change anything. Needed because cookies are shared
   * between all ports of a host, so SameSite does not keep other apps there out.
   */
  function requireSameOrigin(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.headers.origin === appUrl) return next();
    res.status(403).json({ error: 'Request refused: it did not come from this app.' });
  }

  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Always 200, so the app can tell "signed out" from "server not reachable"
  router.get('/session', async (req, res) => {
    try {
      const session = await authService.getSession(readCookie(req, SESSION));
      res.json({
        authEnabled: true,
        authenticated: Boolean(session),
        name: session?.user.name,
        appUrl,
        signInUrl,
      });
    } catch (err) {
      logger.error('Could not check a session', { error: err.message });
      res.status(503).json({ error: 'Could not check your sign-in. Try again in a moment.' });
    }
  });

  router.get('/login', async (req, res) => {
    try {
      const known = readCookie(req, BROWSER);
      const browserId = /^[\w-]{43}$/.test(known || '') ? known : crypto.randomBytes(32).toString('base64url');
      const url = await authService.startLogin(req.query.returnTo, browserId);
      res.cookie(BROWSER, browserId, { ...cookie, maxAge: 10 * 60 * 1000 });
      res.redirect(url);
    } catch (err) {
      logger.error('Could not start a sign-in', { error: err.message });
      res.redirect(`${appUrl}/?signin=failed`);
    }
  });

  router.get('/callback', async (req, res) => {
    try {
      if (req.query.error) throw new Error(`Sign-in server refused: ${req.query.error}`);
      const { sessionId, returnTo, maxAge } = await authService.finishLogin({
        code: req.query.code,
        state: req.query.state,
        browserId: readCookie(req, BROWSER),
      });
      // Replace any earlier session of this browser
      await authService.logout(readCookie(req, SESSION));
      res.cookie(SESSION, sessionId, { ...cookie, maxAge: maxAge * 1000 });
      res.redirect(appUrl + returnTo);
    } catch (err) {
      logger.warn('Sign-in failed', {
        error: String(err.message).slice(0, 200),
        unavailable: err instanceof AuthUnavailableError,
      });
      res.redirect(`${appUrl}/?signin=failed`);
    }
  });

  router.post('/logout', requireSameOrigin, async (req, res) => {
    const id = readCookie(req, SESSION);
    try {
      if (id) {
        await authService.logout(id);
        sseService.closeSession(authService.sessionKey(id));
      }
      res.clearCookie(SESSION, cookie);
      res.json({ success: true });
    } catch (err) {
      logger.error('Could not sign out', { error: err.message });
      res.status(503).json({ error: 'Could not sign out. Try again in a moment.' });
    }
  });

  return { router, requireSession, requireSameOrigin };
}

module.exports = createAuth;
