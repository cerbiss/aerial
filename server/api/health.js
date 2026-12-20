// GET /api/health — for an uptime monitor (UptimeRobot, Better Stack, …): 200 when the site and its
// database answer, 503 when the database does not. It says nothing else about the setup.
const { send } = require('./_lib/pay.js');
const db = require('./_lib/db.js');

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const out = { ok: true, database: 'off' };
  if (db.configured()) {
    try { await db.select('profiles', { select: 'id', limit: '1' }); out.database = 'ok'; }
    catch (e) { console.error('[health] database', e.message); out.ok = false; out.database = 'down'; }
  }
  return send(res, out.ok ? 200 : 503, out);
};
