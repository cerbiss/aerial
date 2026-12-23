// /api/account — the signed-in user's own page.
//   GET   → { user, orders, assigned? }   their orders; boosters also get the orders assigned to them
//           each order carries `chat` (it can be opened) and `unread` (messages not seen yet)
//   PATCH { display_name?, epic_name? }   update their profile
const { send, readJson } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const O = require('./_lib/orders.js');
const C = require('./_lib/chat.js');
const db = require('./_lib/db.js');
const { sameOrigin } = require('./_lib/http.js');

const NAME = /^[\p{L}\p{N} ._'-]{2,40}$/u;
const EPIC = /^[\p{L}\p{N} ._-]{3,32}$/u;   // the same rule the checkout applies

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'PATCH') { res.setHeader('Allow', 'GET, PATCH'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const who = await A.requireUser(req, res);
  if (!who) return;
  try {
    if (req.method === 'GET') {
      const me = who.profile, works = me.role === 'booster' || me.role === 'admin';
      const [mine, given] = await Promise.all([O.listMine(me.id), works ? O.listAssigned(me.id) : []]);
      const [orders, assigned] = await C.decorate(me, mine, given);
      return send(res, 200, { user: A.publicUser(me), orders, ...(works ? { assigned } : {}) });
    }
    if (!sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
    let b;
    try { b = await readJson(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }
    b = b && typeof b === 'object' ? b : {};
    const patch = {};
    if ('display_name' in b) {
      const v = String(b.display_name || '').trim();
      if (!NAME.test(v)) return send(res, 400, { error: 'Il nome può avere lettere, numeri e spazi (da 2 a 40 caratteri).' });
      patch.display_name = v;
    }
    if ('epic_name' in b) {
      const v = String(b.epic_name || '').trim();
      if (v && !EPIC.test(v)) return send(res, 400, { error: 'Il nome Epic Games ha da 3 a 32 caratteri (lettere, numeri, spazi, . _ -).' });
      patch.epic_name = v || null;
    }
    if (!Object.keys(patch).length) return send(res, 400, { error: 'Niente da aggiornare.' });
    const [row] = await db.update('profiles', { id: `eq.${who.profile.id}` }, patch);
    return send(res, 200, { user: A.publicUser(row) });
  } catch (e) {
    console.error('[account]', e);
    return send(res, 503, { error: 'Operazione non riuscita. Riprova tra poco.' });
  }
};
