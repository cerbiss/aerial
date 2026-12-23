// Supabase Postgres over PostgREST, with the project's secret key. Server side only: the secret key
// bypasses row level security, so it must never reach the browser (it is read from the environment).
// No SDK: plain fetch, like the payment code.

const env = k => process.env[k] || '';
const { timedFetch } = require('./net.js');

class DbError extends Error {
  constructor(status, detail) { super(`database ${status}: ${detail}`); this.status = status; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = v => typeof v === 'string' && UUID.test(v);

const configured = () => !!(env('SUPABASE_URL') && env('SUPABASE_SECRET_KEY') && env('SUPABASE_PUBLISHABLE_KEY'));
const baseUrl = () => env('SUPABASE_URL').replace(/\/+$/, '');

function headers(prefer) {
  const key = env('SUPABASE_SECRET_KEY');
  // New-style keys (sb_secret_…) go in `apikey` only; legacy service_role keys are JWTs and also need Authorization.
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  if (prefer) h.Prefer = prefer;
  return h;
}

async function rest(method, table, { query, body, prefer } = {}) {
  const qs = query ? new URLSearchParams(query).toString() : '';
  const r = await timedFetch(`${baseUrl()}/rest/v1/${table}${qs ? `?${qs}` : ''}`, {
    method,
    headers: headers(prefer),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new DbError(r.status, (data && (data.message || data.hint || data.code)) || 'request failed');
  return data;
}

// All of these resolve to an array of rows.
const select = (table, query) => rest('GET', table, { query }).then(r => r || []);
// Every row, a page at a time: Supabase cuts an answer at 1000 rows, and a sum of money must not miss any. Needs `id` in
// the select and an ascending `order` that cannot tie: rows that arrive meanwhile can only make one show up twice.
async function all(table, query, size = 1000) {
  const out = new Map();
  for (let page = 0; page < 200; page++) {
    const rows = await select(table, { ...query, limit: String(size), offset: String(page * size) });
    rows.forEach(r => out.set(r.id, r));
    if (rows.length < size) return [...out.values()];
  }
  throw new DbError(500, `${table}: too many rows`);
}
const insert = (table, row) => rest('POST', table, { body: row, prefer: 'return=representation' }).then(r => r || []);
const update = (table, query, patch) => rest('PATCH', table, { query, body: patch, prefer: 'return=representation' }).then(r => r || []);
// Insert unless the primary key exists already (used for the profile fallback).
const insertIgnore = (table, row) =>
  rest('POST', table, { query: { on_conflict: 'id' }, body: row, prefer: 'resolution=ignore-duplicates,return=representation' }).then(r => r || []);
// Insert, or overwrite the row that already has the same `keys` (the columns of a primary key or unique constraint).
const upsert = (table, keys, row) =>
  rest('POST', table, { query: { on_conflict: keys.join(',') }, body: row, prefer: 'resolution=merge-duplicates,return=representation' }).then(r => r || []);

// Call a Postgres function (see supabase/schema.sql). Resolves to whatever the function returns.
const rpc = (fn, args) => rest('POST', `rpc/${fn}`, { body: args || {} });

module.exports = { DbError, isUuid, configured, select, all, insert, update, insertIgnore, upsert, rpc };
