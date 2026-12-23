// /api/chat — the messages of one order. Who may use it: the order's customer, its booster, any admin.
//   GET  ?order_id=…&after=<message id>   → { side, booster, can_write, messages }   newer than `after`, oldest first
//   POST { order_id, body }               → { message }
// Reading marks what is returned as read. Someone else's order answers 404, like one that does not exist.
const { send, readJson, notify, siteUrl } = require('./_lib/pay.js');
const A = require('./_lib/auth.js');
const C = require('./_lib/chat.js');
const limit = require('./_lib/limit.js');
const { sameOrigin } = require('./_lib/http.js');

const QUIET_MS = 10 * 60 * 1000;   // one notification per burst of messages, not one per line

async function read(req, res, me) {
  const q = new URL(req.url || '/', 'http://x').searchParams;
  const found = await C.orderFor(q.get('order_id'), me);
  if (!found) return send(res, 404, { error: 'Ordine non trovato.' });
  const { order, side } = found;
  const after = /^\d{1,15}$/.test(q.get('after') || '') ? Number(q.get('after')) : 0;
  const { messages, booster } = await C.list(order, side, me, after);
  if (messages.length) await C.markRead(order, me, messages[messages.length - 1].id);
  return send(res, 200, { side, booster, can_write: C.canWrite(order), messages });
}

async function write(req, res, me) {
  if (!sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
  let b;
  try { b = await readJson(req); } catch (e) { return send(res, 400, { error: 'Richiesta non valida.' }); }
  if (!b || typeof b !== 'object') return send(res, 400, { error: 'Richiesta non valida.' });
  const found = await C.orderFor(b.order_id, me);
  if (!found) return send(res, 404, { error: 'Ordine non trovato.' });
  const { order, side } = found;
  if (!C.canWrite(order)) return send(res, 409, { error: 'La chat di questo ordine è chiusa.' });
  const body = C.clean(b.body);
  if (!body) return send(res, 400, { error: 'Scrivi un messaggio.' });
  if (body.length > C.MAX) return send(res, 400, { error: 'Il messaggio è troppo lungo: al massimo 1000 caratteri.' });
  if (C.looksSecret(body)) return send(res, 400, { error: 'Sembra una password: non scriverla in chat, i messaggi restano salvati.' });
  if (limit.refuse(res, send, await limit.check('chat', me.id, 20, 60), 'Stai scrivendo molto in fretta: aspetta un momento.')) return;

  // Asked before saving: the team hears about a customer who starts writing, not about every line that follows.
  const before = side === 'customer' ? await C.lastOf(order) : null;
  const row = await C.send(order, me, body);
  await C.markRead(order, me, row.id);
  if (side === 'customer' && (!before || before.sender_id !== me.id || Date.now() - Date.parse(before.created_at) > QUIET_MS)) {
    // the text stays on the site: the notification only says where to look
    await notify(`💬 Nuovo messaggio sull'ordine #${order.number} da ${order.epic} → ${siteUrl(req)}/admin`);
  }
  return send(res, 200, { message: { id: row.id, body: row.body, at: row.created_at, mine: true, from: side, name: side === 'admin' ? 'Aerial' : me.display_name } });
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const who = await A.requireUser(req, res);
  if (!who) return;
  try {
    return req.method === 'GET' ? await read(req, res, who.profile) : await write(req, res, who.profile);
  } catch (e) {
    console.error('[chat]', e);
    return send(res, 503, { error: 'La chat non è disponibile in questo momento. Riprova tra poco.' });
  }
};
