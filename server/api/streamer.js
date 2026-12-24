// GET /api/streamer?name=… → { deal: { name, pct, own, used } | null }   (used: not their first order, so no discount)
// The order form asks how the customer found us. Whoever says "a streamer" types the name; this says whether we know it
// and what discount it gives. The names are never listed: a list would hand the discount to anybody who picks from it.
const { send } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const partners = require('./_lib/partners.js');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const who = await A.requireUser(req, res);
  if (!who) return;
  try {
    const name = new URL(req.url || '/', 'http://x').searchParams.get('name');
    return send(res, 200, { deal: partners.publicDeal(await partners.named(name, who.profile)) });
  } catch (e) {
    console.error('[streamer]', e);
    return send(res, 503, { error: 'Non riesco a verificare lo sconto in questo momento. Riprova tra poco.' });
  }
};
