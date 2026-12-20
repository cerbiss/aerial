// GET /api/health — for an uptime monitor (UptimeRobot, Better Stack, …): 200 when the site and its
// database answer, 503 when the database does not. It says nothing else about the setup.
//
// The address is public, so the database is asked at most once every 10 seconds per instance: a monitor
// never notices, and nobody can turn this URL into a stream of queries against Supabase.
const { send } = require('./_lib/pay.js');
const db = require('./_lib/db.js');

const CACHE_MS = 10_000;
let last = null;   // { at, out }

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  if (last && Date.now() - last.at < CACHE_MS) return send(res, last.out.ok ? 200 : 503, last.out);
  const out = { ok: true, database: 'off' };
  if (db.configured()) {
    try { await db.select('profiles', { select: 'id', limit: '1' }); out.database = 'ok'; }
    catch (e) { console.error('[health] database', e.message); out.ok = false; out.database = 'down'; }
  }
  last = { at: Date.now(), out };
  return send(res, out.ok ? 200 : 503, out);
};

module.exports.reset = () => { last = null; };   // for the tests
