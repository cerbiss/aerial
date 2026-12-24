// Cookie and request-origin helpers for the account, admin and checkout endpoints.
// The browser never sees a Supabase token: the session lives in two HttpOnly cookies.

const COOKIE_AT = 'aerial_at';   // access token (short lived, ~1 h)
const COOKIE_RT = 'aerial_rt';   // refresh token (30 days)

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const name = part.slice(0, i).trim();
    if (!name) return;
    try { out[name] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { /* ignore a broken cookie */ }
  });
  return out;
}

const hostOf = req => String(req.headers['x-forwarded-host'] || req.headers.host || '');
const isLocal = req => /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(hostOf(req));

// Without maxAgeSec the browser drops the cookie when it is closed.
function cookie(req, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAgeSec !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`);
  if (!isLocal(req)) parts.push('Secure');
  return parts.join('; ');
}

const sessionCookies = (req, s) => [
  cookie(req, COOKIE_AT, s.access_token, s.expires_in || 3600),
  cookie(req, COOKIE_RT, s.refresh_token, 60 * 60 * 24 * 30),
];
const clearCookies = req => [cookie(req, COOKIE_AT, '', 0), cookie(req, COOKIE_RT, '', 0)];

// CSRF guard for everything that changes data. A cross-site form or fetch cannot add this header
// without a CORS preflight, which these endpoints never approve; Origin, when sent, must be ours.
function sameOrigin(req) {
  if (req.headers['x-requested-with'] !== 'aerial') return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      const o = new URL(origin).host;
      if (o !== String(req.headers.host || '') && o !== hostOf(req)) return false;
    } catch (e) { return false; }
  }
  return true;
}

module.exports = { COOKIE_AT, COOKIE_RT, parseCookies, cookie, sessionCookies, clearCookies, sameOrigin, hostOf };
