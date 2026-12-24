// /api/auth — sign up, sign in, sign out and password recovery.
//   GET                                   → { enabled, user, paypal, deal, again }  (user is null when nobody is signed in;
//                                           paypal says whether it can be offered as a payment method;
//                                           deal is the streamer link in force, see _lib/partners.js, or null;
//                                           again is there when this customer has ordered before)
//   POST { action: 'signup' | 'login' | 'logout' | 'recover' | 'session' | 'reset', … }
//   POST { action: 'link', remember }     → the visitor's answer to "shall we remember this discount for 30 days?"
// Passwords are checked by Supabase Auth, never stored here. The session goes into HttpOnly cookies.
const { send, readJson, siteUrl, paypalReady } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const db = require('./_lib/db.js');
const limit = require('./_lib/limit.js');
const partners = require('./_lib/partners.js');
const { isWeak } = require('./_lib/passwords.js');
const { clientIp } = require('../ratelimit.js');
const { sameOrigin, sessionCookies, clearCookies, parseCookies, COOKIE_AT } = require('./_lib/http.js');

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const NAME = /^[\p{L}\p{N} ._'-]{2,40}$/u;
const clean = v => String(v == null ? '' : v).trim();
const GENERIC = 'Non è stato possibile completare la richiesta. Controlla i dati e riprova.';
const SUSPENDED = 'Questo account è sospeso. Scrivici se pensi sia un errore.';

function authError(res, e, fallback) {
  if (e.code === 'email_not_confirmed') return send(res, 403, { error: 'Conferma prima la tua email: ti abbiamo scritto un link.' });
  if (e.code === 'invalid_credentials' || (e.status === 400 && /invalid login/i.test(e.message))) return send(res, 401, { error: 'Email o password non corretti.' });
  if (e.code === 'weak_password') return send(res, 400, { error: 'La password è troppo debole: usa più caratteri e non una password comune.' });
  if (e.code === 'same_password') return send(res, 400, { error: 'Scegli una password diversa dalla precedente.' });
  if (e.status === 429 || /rate_limit/i.test(e.code)) return send(res, 429, { error: 'Troppi tentativi: riprova tra qualche minuto.' });
  if (e.status >= 500) throw e;
  return send(res, 400, { error: fallback || GENERIC });
}

// A discount that cannot be read right now must not stop anybody from signing in.
async function dealOf(req, profile) {
  try {
    const again = Boolean(profile) && await partners.hasBought(profile.id), deal = await partners.dealFor(req, profile, again);
    if (profile) await partners.keep(profile.id, deal);
    return { deal: partners.publicDeal(deal), ...(again ? { again } : {}) };
  } catch (e) { console.error('[auth] link', e.message); return { deal: null }; }
}

async function me(req, res) {
  const paypal = paypalReady();
  if (!db.configured()) return send(res, 200, { enabled: false, user: null, paypal, deal: null });
  try {
    const who = await A.resolve(req, res);
    const profile = who && !who.profile.banned ? who.profile : null;
    return send(res, 200, { enabled: true, user: profile ? A.publicUser(profile) : null, paypal, ...await dealOf(req, profile) });
  } catch (e) {
    console.error('[auth]', e);
    return send(res, 200, { enabled: true, user: null, unavailable: true, paypal, deal: null });
  }
}

function checkPassword(res, password, email) {
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    send(res, 400, { error: 'La password deve avere da 8 a 72 caratteri.' });
    return false;
  }
  if (isWeak(password, email)) {
    send(res, 400, { error: 'La password è troppo comune o troppo facile da indovinare: scegline un’altra.' });
    return false;
  }
  return true;
}

// Per-address and per-email ceilings, shared by every instance (see _lib/limit.js). A person needs a few
// tries; a script needs hundreds. `ip` and `mail` are only ever stored hashed.
const WINDOW = { login: 600, signup: 3600, recover: 3600, link: 600 };
async function throttle(req, res, scope, tries) {
  const ip = clientIp(req.headers);
  for (const [who, max] of tries(ip)) {
    if (limit.refuse(res, send, await limit.check(scope, who, max, WINDOW[scope]))) return true;
  }
  return false;
}

// Added to the address in the emails we send, so the page they open is in the reader's language.
const langOf = b => (b.lang === 'en' ? '&lang=en' : '');

async function signup(req, res, b) {
  const email = clean(b.email).toLowerCase(), password = String(b.password || ''), name = clean(b.display_name);
  if (email.length > 254 || !EMAIL.test(email)) return send(res, 400, { error: 'Inserisci un’email valida.' });
  if (!checkPassword(res, password, email)) return;
  if (name && !NAME.test(name)) return send(res, 400, { error: 'Il nome può avere lettere, numeri e spazi (da 2 a 40 caratteri).' });
  if (b.consent !== true) return send(res, 400, { error: 'Conferma di avere 18 anni, oppure il consenso di un genitore o tutore.' });
  if (await throttle(req, res, 'signup', ip => [[ip, 5]])) return;   // 5 new accounts an hour from one address
  try {
    const r = await A.signUp(email, password, { display_name: name || email.split('@')[0] }, `${siteUrl(req)}/accedi?confermato=1${langOf(b)}`, clientIp(req.headers));
    // the confirmation email may be opened on another device: a link the visitor wants remembered goes onto the account now
    const id = (r.user || r).id;
    if (db.isUuid(id)) await dealOf(req, { id });
    if (r.access_token) {   // email confirmation is switched off in Supabase: signed in right away
      res.setHeader('Set-Cookie', sessionCookies(req, r));
      return send(res, 200, { ok: true, signedIn: true });
    }
    return send(res, 200, { ok: true, confirm: true });
  } catch (e) {
    if (e instanceof A.AuthError) return authError(res, e, 'Non è stato possibile creare l’account. Se ne hai già uno, accedi o recupera la password.');
    throw e;
  }
}

async function login(req, res, b) {
  const email = clean(b.email).toLowerCase(), password = String(b.password || '');
  if (!EMAIL.test(email) || !password) return send(res, 400, { error: 'Inserisci email e password.' });
  // 30 tries per address in ten minutes, and 8 per address + email pair: guessing one account's password
  // from one place stops quickly, while a stranger cannot lock the real owner out from somewhere else.
  if (await throttle(req, res, 'login', ip => [[ip, 30], [`${ip}|${email}`, 8]])) return;
  try {
    const s = await A.signIn(email, password, clientIp(req.headers));
    const profile = await A.ensureProfile(s.user);
    if (profile.banned) return send(res, 403, { error: SUSPENDED });
    res.setHeader('Set-Cookie', sessionCookies(req, s));
    return send(res, 200, { ok: true, user: A.publicUser(profile) });
  } catch (e) {
    if (e instanceof A.AuthError) return authError(res, e);
    throw e;
  }
}

async function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE_AT];
  if (token) { try { await A.signOut(token); } catch (e) { /* the cookies are cleared either way */ } }
  res.setHeader('Set-Cookie', clearCookies(req));
  return send(res, 200, { ok: true });
}

async function recover(req, res, b) {
  const email = clean(b.email).toLowerCase();
  if (!EMAIL.test(email)) return send(res, 400, { error: 'Inserisci un’email valida.' });
  // 5 emails an hour per address, 3 per mailbox: nobody can fill someone's inbox, or use up the
  // project's email allowance (Supabase's built-in sender is only a few messages an hour).
  if (await throttle(req, res, 'recover', ip => [[ip, 5], [email, 3]])) return;
  try { await A.recover(email, `${siteUrl(req)}/accedi?reset=1${langOf(b)}`, clientIp(req.headers)); } catch (e) { console.error('[auth] recover', e.message); }
  return send(res, 200, { ok: true });   // same answer whether or not the address has an account
}

// The links in Supabase's emails (confirm address, reset password) land on /accedi with the tokens
// in the URL fragment. The page hands them here and the server turns them into the cookie session.
async function sessionFromLink(req, res, b) {
  const at = clean(b.access_token), rt = clean(b.refresh_token);
  if (!at || !rt || at.length > 4096 || rt.length > 512) return send(res, 400, { error: GENERIC });
  if (await throttle(req, res, 'link', ip => [[ip, 30]])) return;
  try {
    const user = await A.getUser(at);
    const profile = await A.ensureProfile(user);
    if (profile.banned) return send(res, 403, { error: SUSPENDED });
    const ttl = Math.min(Math.max(Number(b.expires_in) || 3600, 60), 86400);
    res.setHeader('Set-Cookie', sessionCookies(req, { access_token: at, refresh_token: rt, expires_in: ttl }));
    return send(res, 200, { ok: true, user: A.publicUser(profile) });
  } catch (e) {
    if (e instanceof A.AuthError) return send(res, 401, { error: 'Il link non è più valido: richiedine uno nuovo.' });
    throw e;
  }
}

async function reset(req, res, b) {
  const at = clean(b.access_token), rt = clean(b.refresh_token), password = String(b.password || '');
  if (!at || at.length > 4096) return send(res, 400, { error: GENERIC });
  if (!checkPassword(res, password)) return;
  if (await throttle(req, res, 'link', ip => [[ip, 30]])) return;
  try {
    await A.updatePassword(at, password);
  } catch (e) {
    if (e instanceof A.AuthError && (e.status === 401 || e.status === 403)) return send(res, 401, { error: 'Il link non è più valido: richiedine uno nuovo.' });
    if (e instanceof A.AuthError) return authError(res, e);
    throw e;
  }
  // A password reset is what someone does when they fear the account was taken: end every other session
  // (a thief's included), keep this one. If Supabase cannot do it right now the new password still stands.
  try { await A.signOut(at, 'others'); } catch (e) { console.error('[auth] could not end the other sessions', e.message); }
  return rt ? sessionFromLink(req, res, b) : send(res, 200, { ok: true });
}

// Works without an account: the answer is in the cookie. With one, the next page load puts the link on the profile.
function rememberLink(req, res, b) {
  const set = partners.answerCookie(req, b.remember === true);
  if (!set) return send(res, 409, { error: 'Lo sconto del link non vale più: ricarica la pagina.' });
  res.setHeader('Set-Cookie', set);
  return send(res, 200, { ok: true });
}

module.exports = async (req, res) => {
  if (req.method === 'GET') return me(req, res);
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  if (!db.configured()) return send(res, 503, { error: 'Gli account non sono ancora attivi su questo sito.' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }
  if (!body || typeof body !== 'object') return send(res, 400, { error: 'Richiesta non valida.' });
  try {
    switch (body.action) {
      case 'signup': return await signup(req, res, body);
      case 'login': return await login(req, res, body);
      case 'logout': return await logout(req, res);
      case 'recover': return await recover(req, res, body);
      case 'session': return await sessionFromLink(req, res, body);
      case 'reset': return await reset(req, res, body);
      case 'link': return rememberLink(req, res, body);
      default: return send(res, 400, { error: 'Azione non valida.' });
    }
  } catch (e) {
    console.error('[auth]', e);
    return send(res, 503, { error: 'Il servizio account non è disponibile. Riprova tra poco.' });
  }
};
