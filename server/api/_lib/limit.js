// Rate limits that every serverless instance shares.
//
// The counters live in Postgres (public.rate_limits, one atomic call to public.rate_limit_hit; see
// supabase/schema.sql), so a script cannot get a fresh allowance by landing on another instance.
// Keys are hashed: the table never holds an email address or an IP address in the clear.
//
// If the function is not installed yet, or the database does not answer, this falls back to the
// in-memory limiter (server/ratelimit.js) instead of blocking everybody or letting everybody through.

const crypto = require('node:crypto');
const db = require('./db.js');
const memory = require('../../ratelimit.js');

const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 32);

let warned = false;

/**
 * Count one attempt and say whether it is allowed.
 * @param scope      what is being limited ('login', 'signup', …)
 * @param who        what the limit is per (an address, an email, a user id); hashed before it is stored
 * @param max        attempts allowed in the window
 * @param windowSec  length of the window, in seconds
 * @returns {Promise<{ ok: boolean, retryAfter: number }>}
 */
async function check(scope, who, max, windowSec) {
  const key = `${scope}:${digest(who)}`;
  if (db.configured()) {
    try {
      const out = await db.rpc('rate_limit_hit', { p_key: key, p_max: max, p_window_seconds: windowSec });
      const row = Array.isArray(out) ? out[0] : out;
      if (row && typeof row.allowed === 'boolean') return { ok: row.allowed, retryAfter: Math.max(1, Number(row.retry_after) || windowSec) };
    } catch (e) {
      if (!warned) { warned = true; console.error('[limit] shared limiter unavailable, using the in-memory one:', e.message); }
    }
  }
  return memory.hit(key, max, windowSec * 1000);
}

// Sends the 429 answer when a check failed. Returns true when the request must stop.
function refuse(res, send, r, message) {
  if (r.ok) return false;
  res.setHeader('Retry-After', String(r.retryAfter));
  send(res, 429, { error: message || 'Troppi tentativi: riprova tra qualche minuto.' });
  return true;
}

module.exports = { check, refuse, digest };
