// /api/account — the signed-in user's own page.
//   GET   → { user, orders, assigned?, link? }   their orders; boosters also get the orders assigned to them, and
//           streamers their link with what it earned
//           each order carries `chat` (it can be opened) and `unread` (messages not seen yet)
//   PATCH { display_name?, epic_name? }   update their profile
//   POST  { action, order_id, reason? }   → { ok, status }
//           start, deliver    the booster of the order: work has begun, work is done
//           confirm, reopen   its customer: it is done (closes it), it is not done yet (needs a reason, which goes in the chat)
const { send, readJson, siteUrl } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const O = require('./_lib/orders.js');
const C = require('./_lib/chat.js');
const partners = require('./_lib/partners.js');
const db = require('./_lib/db.js');
const { sameOrigin } = require('./_lib/http.js');

const NAME = /^[\p{L}\p{N} ._'-]{2,40}$/u;
const EPIC = /^[\p{L}\p{N} ._-]{3,32}$/u;   // the same rule the checkout applies

const REASON = { min: 5, max: 500 };

async function act(req, res, me, b) {
  const site = siteUrl(req);
  let row;
  switch (b.action) {
    case 'start': row = await O.start(await O.own(b.order_id, me, 'booster'), me); break;
    case 'deliver':
      row = await O.deliver(await O.own(b.order_id, me, 'booster'), me);
      await O.tell('delivered', row, site);
      break;
    case 'confirm':
      row = await O.confirm(await O.own(b.order_id, me, 'customer'), me);
      await O.tell('completed', row, site);
      break;
    case 'reopen': {
      const order = await O.own(b.order_id, me, 'customer'), reason = C.clean(b.reason);
      if (reason.length < REASON.min) return send(res, 400, { error: 'Scrivi in poche parole che cosa manca.' });
      if (reason.length > REASON.max) return send(res, 400, { error: 'Il motivo è troppo lungo: al massimo 500 caratteri.' });
      if (C.looksSecret(reason)) return send(res, 400, { error: 'Sembra una password: non scriverla in chat, i messaggi restano salvati.' });
      row = await O.reopen(order, me, reason);
      // the booster finds the reason where they already talk; it is in the order's history too, so a failure here loses nothing
      try { await C.markRead(order, me, (await C.send(order, me, reason)).id); } catch (e) { console.error('[account] reopen message', e.message); }
      await O.tell('reopened', row, site);
      break;
    }
    default: return send(res, 400, { error: 'Azione non valida.' });
  }
  return send(res, 200, { ok: true, status: row.status });
}

module.exports = async (req, res) => {
  if (!['GET', 'PATCH', 'POST'].includes(req.method)) { res.setHeader('Allow', 'GET, PATCH, POST'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const who = await A.requireUser(req, res);
  if (!who) return;
  try {
    if (req.method === 'GET') {
      await O.settle();
      const me = who.profile, works = me.role === 'booster' || me.role === 'admin';
      const [mine, given, link] = await Promise.all([O.listMine(me.id), works ? O.listAssigned(me.id) : [], partners.mine(me)]);
      const [orders, assigned] = await C.decorate(me, mine, given);
      return send(res, 200, { user: A.publicUser(me), orders, ...(works ? { assigned } : {}), ...(link ? { link } : {}) });
    }
    if (!sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
    let b;
    try { b = await readJson(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }
    b = b && typeof b === 'object' ? b : {};
    if (req.method === 'POST') return await act(req, res, who.profile, b);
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
    if (e instanceof O.OrderOpError) return send(res, e.status, { error: e.message });
    console.error('[account]', e);
    return send(res, 503, { error: 'Operazione non riuscita. Riprova tra poco.' });
  }
};
