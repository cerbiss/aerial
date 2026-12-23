// /api/admin — the admin panel's data and actions. Only accounts with the `admin` role get in;
// the role comes from the database on every request, never from anything the browser sends.
//   GET  ?view=orders&status=a,b&q=…   orders (with customer, booster, chat and unread) and counts per status
//   GET  ?view=users&role=&q=…         every account
//   GET  ?view=boosters                accounts that can be picked as booster
//   GET  ?view=history&order_id=…      what happened to one order
//   POST { action: 'assign', order_id, booster_id }   pick (or change) the booster
//   POST { action: 'start' | 'deliver' | 'complete', order_id }   the steps, on behalf of the booster or the customer
//   POST { action: 'refund', order_id, amount_cents }   give back all or part of what was paid
//   POST { action: 'cancel', order_id }               only before the payment
//   POST { action: 'set_role', user_id, role }        customer | booster | admin
//   POST { action: 'set_banned', user_id, banned }    suspend or reinstate an account
const { send, readJson, siteUrl } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const O = require('./_lib/orders.js');
const C = require('./_lib/chat.js');
const { sameOrigin } = require('./_lib/http.js');

async function read(req, res, who) {
  const q = new URL(req.url || '/', 'http://x').searchParams;
  switch (q.get('view')) {
    case 'orders': {
      await O.settle();
      const statuses = String(q.get('status') || '').split(',').filter(Boolean);
      const [found, counts] = await Promise.all([O.listAdmin({ statuses, q: q.get('q') }), O.counts()]);
      const [orders] = await C.decorate(who.profile, found);
      return send(res, 200, { orders, counts });
    }
    case 'users': return send(res, 200, { users: await O.listUsers({ q: q.get('q'), role: q.get('role') }) });
    case 'boosters': return send(res, 200, { boosters: await O.listBoosters() });
    case 'history': return send(res, 200, { events: await O.history(q.get('order_id')) });
    default: return send(res, 400, { error: 'Vista non valida.' });
  }
}

async function act(req, res, who) {
  let b;
  try { b = await readJson(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }
  if (!b || typeof b !== 'object') return send(res, 400, { error: 'Richiesta non valida.' });
  const me = who.profile;
  switch (b.action) {
    case 'assign': await O.assign(b.order_id, b.booster_id, me); break;
    case 'start': await O.start(await O.getOrder(b.order_id), me); break;
    case 'deliver': await O.tell('delivered', await O.deliver(await O.getOrder(b.order_id), me), siteUrl(req)); break;
    case 'refund': await O.tell('refunded', await O.refund(b.order_id, b.amount_cents, me), siteUrl(req), b.amount_cents); break;
    case 'cancel': await O.cancel(b.order_id, me); break;
    case 'complete': await O.complete(b.order_id, me); break;
    case 'set_role': await O.setRole(me, b.user_id, b.role); break;
    case 'set_banned': await O.setBanned(me, b.user_id, b.banned === true); break;
    default: return send(res, 400, { error: 'Azione non valida.' });
  }
  return send(res, 200, { ok: true });
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const who = await A.requireUser(req, res, ['admin']);
  if (!who) return;
  if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
  try {
    return req.method === 'GET' ? await read(req, res, who) : await act(req, res, who);
  } catch (e) {
    if (e instanceof O.OrderOpError) return send(res, e.status, { error: e.message });
    console.error('[admin]', e);
    return send(res, 503, { error: 'Operazione non riuscita. Riprova tra poco.' });
  }
};
