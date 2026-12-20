// Accounts: Supabase Auth (GoTrue) over REST, and the session checks every protected endpoint uses.
//
// The browser never holds a Supabase token. Login happens on our server, which keeps the session in
// HttpOnly cookies (see http.js); each request resolves the cookie to a user here, then to a profile
// row that carries the role (customer, booster, admin) and the suspended flag.

const db = require('./db.js');
const { send } = require('./pay.js');
const { parseCookies, sessionCookies, clearCookies, COOKIE_AT, COOKIE_RT } = require('./http.js');

const env = k => process.env[k] || '';
const { timedFetch } = require('./net.js');
const { clientIp } = require('../../ratelimit.js');

class AuthError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code || ''; }
}

// Supabase rate-limits sign-ups, sign-ins, recoveries and refreshes per IP address (30 per 5 minutes), and by
// default the address it sees is our server's, shared by every visitor. With SUPABASE_FORWARD_IP=1 and
// "Enable IP address forwarding" switched on (Supabase → Authentication → Rate Limits), those calls carry the
// visitor's own address (sb-forwarded-for) and use the secret key, which Supabase requires for forwarding:
// one visitor can then no longer use up the allowance of all the others. Off by default.
const IP = /^[0-9a-f:.]{3,45}$/i;
const forwarding = () => env('SUPABASE_FORWARD_IP') === '1' && !!env('SUPABASE_SECRET_KEY');

let warnedForward = false;

async function gotrue(path, { method = 'POST', body, token, query, ip } = {}) {
  const qs = query ? `?${new URLSearchParams(query)}` : '';
  const send = forward => {
    const headers = { apikey: forward ? env('SUPABASE_SECRET_KEY') : env('SUPABASE_PUBLISHABLE_KEY'), 'Content-Type': 'application/json' };
    if (forward) headers['sb-forwarded-for'] = ip;
    if (token) headers.Authorization = `Bearer ${token}`;
    return timedFetch(`${env('SUPABASE_URL').replace(/\/+$/, '')}/auth/v1${path}${qs}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
  };
  const forward = forwarding() && !token && IP.test(String(ip || ''));
  let r = await send(forward);
  // A wrong password or an unknown refresh token is a 400 from Supabase; 401/403 means it did not accept the
  // key or the forwarding setup. Never lock everybody out because of that: ask again the ordinary way.
  if (forward && (r.status === 401 || r.status === 403)) {
    if (!warnedForward) { warnedForward = true; console.error(`[auth] Supabase refused the forwarded-IP call (${r.status}); using the ordinary one. Check SUPABASE_FORWARD_IP and the "Enable IP address forwarding" switch.`); }
    r = await send(false);
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new AuthError(r.status, d.msg || d.message || d.error_description || String(d.error || 'auth error'), d.error_code || d.code || d.error);
  return d;
}

const redirectQuery = to => (to ? { redirect_to: to } : undefined);
// `ip` is the visitor's address, used only when forwarding is on (see above)
const signUp = (email, password, data, redirectTo, ip) => gotrue('/signup', { body: { email, password, data }, query: redirectQuery(redirectTo), ip });
const signIn = (email, password, ip) => gotrue('/token', { query: { grant_type: 'password' }, body: { email, password }, ip });
const refresh = (refreshToken, ip) => gotrue('/token', { query: { grant_type: 'refresh_token' }, body: { refresh_token: refreshToken }, ip });
const getUser = token => gotrue('/user', { method: 'GET', token });
// scope 'local' ends this session; 'others' ends every other session of the same account (after a password reset)
const signOut = (token, scope = 'local') => gotrue('/logout', { token, query: { scope } });
const recover = (email, redirectTo, ip) => gotrue('/recover', { body: { email }, query: redirectQuery(redirectTo), ip });
const updatePassword = (token, password) => gotrue('/user', { method: 'PUT', token, body: { password } });

// The profile row is created by a database trigger at sign-up; this covers accounts that predate it.
async function ensureProfile(user) {
  const find = async () => (await db.select('profiles', { id: `eq.${user.id}`, select: '*', limit: '1' }))[0];
  let p = await find();
  if (!p) {
    const name = ((user.user_metadata || {}).display_name || String(user.email || '').split('@')[0]).slice(0, 40);
    await db.insertIgnore('profiles', { id: user.id, email: user.email || '', display_name: name });
    p = await find();
  }
  return p;
}

// Cookie → { user, token, profile }, or null when nobody is signed in. Refreshes an expired access
// token with the refresh cookie (and re-sets both). Throws only when Supabase itself is unreachable.
async function resolve(req, res) {
  const c = parseCookies(req.headers.cookie);
  const check = async t => {
    try { return await getUser(t); } catch (e) { if (e instanceof AuthError && e.status < 500) return null; throw e; }
  };
  let user = null, token = null;
  if (c[COOKIE_AT]) { token = c[COOKIE_AT]; user = await check(token); }
  if (!(user && user.id) && c[COOKIE_RT]) {
    let s = null;
    try { s = await refresh(c[COOKIE_RT], clientIp(req.headers)); } catch (e) { if (!(e instanceof AuthError) || e.status >= 500) throw e; }
    if (s && s.access_token) {
      token = s.access_token;
      user = s.user || await check(token);
      res.setHeader('Set-Cookie', sessionCookies(req, s));
    } else {
      res.setHeader('Set-Cookie', clearCookies(req));
    }
  }
  if (!(user && user.id)) return null;
  return { user, token, profile: await ensureProfile(user) };
}

// For endpoints that need a signed-in user (optionally with one of `roles`). Sends the error reply
// itself and returns null when the request must stop.
async function requireUser(req, res, roles) {
  if (!db.configured()) { send(res, 503, { error: 'Gli account non sono ancora attivi su questo sito.' }); return null; }
  let who;
  try { who = await resolve(req, res); } catch (e) {
    console.error('[auth]', e);
    send(res, 503, { error: 'Il servizio account non è disponibile. Riprova tra poco.' });
    return null;
  }
  if (!who) { send(res, 401, { error: 'Accedi per continuare.' }); return null; }
  if (who.profile.banned) { send(res, 403, { error: 'Questo account è sospeso. Scrivici se pensi sia un errore.' }); return null; }
  if (roles && !roles.includes(who.profile.role)) { send(res, 403, { error: 'Non hai i permessi per farlo.' }); return null; }
  return who;
}

const publicUser = p => ({ id: p.id, email: p.email, display_name: p.display_name, epic_name: p.epic_name || '', role: p.role });

module.exports = {
  AuthError, signUp, signIn, refresh, getUser, signOut, recover, updatePassword,
  ensureProfile, resolve, requireUser, publicUser,
};
