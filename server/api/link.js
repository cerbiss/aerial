// GET /r/<slug> (and /en/r/<slug>): a streamer's link. Remembers it for this visit (the page asks whether to make it 30
// days, see _lib/partners.js) and shows the coaching plans, with the discount already on every price. A link that does not exist, or was switched off, is just the home page.
const { redirect, send } = require('./_lib/pay.js');
const partners = require('./_lib/partners.js');
const db = require('./_lib/db.js');

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const [, lang, given] = /^(?:\/(it|en))?\/r\/([^/?#]+)/.exec(req.url || '') || [];
  const slug = String(given || '').toLowerCase(), home = lang === 'en' ? '/en' : '/';
  let good = false;
  if (db.configured() && partners.SLUG.test(slug)) {
    // the database not answering is no reason to lose the link: whether it is good is checked again before any discount
    try { good = Boolean(await partners.find({ slug: `eq.${slug}` })); } catch (e) { console.error('[link]', e.message); good = true; }
  }
  if (!good) return redirect(res, home);
  res.setHeader('Set-Cookie', partners.linkCookie(req, slug));
  return redirect(res, `${home}#coaching`);
};
