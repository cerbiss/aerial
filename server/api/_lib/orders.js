// Orders and users: the rules the account pages and the admin panel act through. All database access goes through here.
//
// An order moves   pending → paid → assigned → active → delivered → completed.
//   pending    the payment page was opened          paid       the money is in, nobody works on it yet
//   assigned   an admin picked the booster          active     the booster has started
//   delivered  the booster says it is done; the customer confirms, or sends it back to active, or says nothing
//              for three days and it closes by itself
// From `paid` on, an admin can give the money back: all of it (refunded) or a part (completed). A pending order
// can be canceled. Every step is a conditional update ("only if the status is still X"), so two people clicking
// at once, or a retried webhook, cannot push an order through the same step twice.

const db = require('./db.js');
const pay = require('./pay.js');

class OrderOpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const STATUSES = ['pending', 'paid', 'assigned', 'active', 'delivered', 'completed', 'refunded', 'canceled'];
const OPEN = ['paid', 'assigned', 'active', 'delivered'];   // paid for and not closed yet
const AUTO_CLOSE_MS = 3 * 864e5;                            // a delivered order nobody answers closes after three days
const REFUND_STALE_MS = 2 * 60 * 1000;                      // no request lives this long: a refund still marked as running has died
const ROLES = ['customer', 'booster', 'admin'];
const WORKERS = ['booster', 'admin'];   // roles an order can be assigned to
const now = () => new Date().toISOString();
const eq = v => `eq.${v}`;
const inList = list => `in.(${list.join(',')})`;
const need = (cond, status, message) => { if (!cond) throw new OrderOpError(status, message); };
// Somebody moved the order between looking at it and acting on it.
const unchanged = cond => need(cond, 409, 'L’ordine è cambiato: ricarica la pagina.');
// Orders from before customers paid upfront have no `paid_at`: their money was held and charged another way.
const paidHere = cond => need(cond, 409, 'Questo ordine è stato pagato con il vecchio sistema: gestiscilo da Stripe o PayPal.');

async function event(orderId, actorId, type, data = {}) {
  try { await db.insert('order_events', { order_id: orderId, actor_id: actorId || null, type, data }); }
  catch (e) { console.error('[order_events]', e); }   // the history must never block the money
}

// Who changed whose role or suspension (public.audit_log: the server can add rows, never edit or delete them).
// A failure is logged, not thrown: a missing log line must not stop an admin from suspending an account.
async function audit(actorId, action, targetId, data = {}) {
  try { await db.insert('audit_log', { actor_id: actorId || null, action, target_id: targetId || null, data }); }
  catch (e) { console.error('[audit_log]', e); }
}

async function getOrder(id) {
  need(db.isUuid(id), 400, 'Ordine non valido.');
  const [o] = await db.select('orders', { id: eq(id), select: '*', limit: '1' });
  need(o, 404, 'Ordine non trovato.');
  return o;
}

// ---------- checkout side ----------
async function create(profile, o) {
  const order = {
    user_id: profile.id, kind: o.kind, title: o.name, details: o.details || {},
    amount_cents: o.cents, method: o.method, epic: o.epic, ...o.link,   // o.link: the streamer link it came from (see partners.js)
    refunded_cents: 0,   // written on purpose: on a database without the refund columns this fails, before anybody pays
  };
  // o.source: how the customer found us. Not worth losing a sale for: on a database that has not got those columns yet
  // the order is saved without them (the history has them anyway).
  const [row] = await db.insert('orders', { ...order, ...o.source }).catch(e => {
    if (e.status === 400 && /'source/.test(e.message)) return db.insert('orders', order);
    throw e;
  });
  await event(row.id, profile.id, 'created', { method: o.method, amount_cents: o.cents, ...o.source });
  return row;
}

async function attachProvider(id, patch) {
  const [row] = await db.update('orders', { id: eq(id) }, patch);
  return row;
}

// The payment page could not be opened: the order never existed as far as the customer knows. Why it could not is kept in
// the order's history, for the admin: Stripe says there what is wrong with the account or the key.
async function abandon(id, reason) {
  await event(id, null, 'checkout_failed', { error: String(reason || '').slice(0, 300) });
  await db.update('orders', { id: eq(id), status: eq('pending') }, { status: 'canceled', canceled_at: now() });
}

// The provider has the money. Returns the row only on the first time (webhooks are retried).
async function markPaid(match, patch) {
  const [row] = await db.update('orders', { ...match, status: eq('pending') }, { status: 'paid', paid_at: now(), ...patch });
  if (row) await event(row.id, null, 'paid', {});
  return row || null;
}

// ---------- the work: the booster, the customer, or an admin on their behalf ----------
// One step, taken only from the statuses in `from`; everybody else finds the order already moved.
async function step(o, from, patch) {
  unchanged(from.includes(o.status));
  const [row] = await db.update('orders', { id: eq(o.id), status: inList(from) }, patch);
  unchanged(row);
  return row;
}

// The order as this person's own work (`booster`) or own purchase (`customer`); not theirs is the same as not there.
async function own(orderId, me, side) {
  const [o] = db.isUuid(orderId) ? await db.select('orders', { id: eq(orderId), select: '*', limit: '1' }) : [];
  const theirs = o && (side === 'booster' ? o.booster_id === me.id && WORKERS.includes(me.role) : o.user_id === me.id && o.status !== 'pending');
  need(theirs, 404, 'Ordine non trovato.');
  return o;
}

async function start(o, actor) {
  paidHere(o.status !== 'assigned' || o.paid_at);
  const row = await step(o, ['assigned'], { status: 'active' });
  await event(o.id, actor.id, 'started', {});
  return row;
}

async function deliver(o, actor) {
  paidHere(o.status !== 'active' || o.paid_at);
  const row = await step(o, ['active'], { status: 'delivered', delivered_at: now() });
  await event(o.id, actor.id, 'delivered', {});
  return row;
}

async function confirm(o, actor) {
  const row = await step(o, ['active', 'delivered'], { status: 'completed', completed_at: now() });
  await event(o.id, actor.id, 'completed', { by: 'customer' });
  return row;
}

async function reopen(o, actor, reason) {
  const row = await step(o, ['delivered'], { status: 'active', delivered_at: null });
  await event(o.id, actor.id, 'reopened', { reason });
  return row;
}

// Closes what the customer has not answered for three days. Runs when orders are listed, so no timer is needed;
// if it fails the order simply stays "delivered" until the next time.
async function settle() {
  try {
    const before = new Date(Date.now() - AUTO_CLOSE_MS).toISOString();
    const rows = await db.update('orders', { status: eq('delivered'), delivered_at: `lt.${before}` }, { status: 'completed', completed_at: now() });
    for (const o of rows) await event(o.id, null, 'completed', { by: 'auto' });
  } catch (e) { console.error('[orders] settle', e.message); }
}

// ---------- admin actions ----------
async function assign(orderId, boosterId, actor) {
  need(db.isUuid(orderId) && db.isUuid(boosterId), 400, 'Scegli un ordine e un booster.');
  const [b] = await db.select('profiles', { id: eq(boosterId), select: 'id,role,banned,display_name', limit: '1' });
  need(b && WORKERS.includes(b.role) && !b.banned, 400, 'Scegli un booster valido.');
  const o = await getOrder(orderId);
  need(OPEN.includes(o.status), 409, 'L’ordine non si può più assegnare: ricarica la pagina.');
  if (o.booster_id === boosterId && o.status !== 'paid') return o;   // already theirs: nothing to change
  // someone new has not started yet; work already delivered stays delivered
  const [row] = await db.update('orders', { id: eq(o.id), status: eq(o.status) }, { booster_id: boosterId, status: o.status === 'delivered' ? 'delivered' : 'assigned' });
  unchanged(row);
  await event(o.id, actor.id, 'assigned', { booster_id: boosterId, booster: b.display_name });
  return row;
}

async function complete(orderId, actor) {
  const o = await getOrder(orderId);
  need(OPEN.includes(o.status), 409, 'Si può completare solo un ordine pagato e ancora aperto.');
  paidHere(o.paid_at || o.status === 'active');
  const row = await step(o, OPEN, { status: 'completed', completed_at: now() });
  await event(o.id, actor.id, 'completed', { by: 'admin' });
  return row;
}

// Only before the payment. The payment page is closed first: an order that is gone must not be payable.
async function cancel(orderId, actor) {
  const o = await getOrder(orderId);
  need(o.status === 'pending', 409, 'Si può annullare solo un ordine non pagato: per gli altri usa il rimborso.');
  need(!o.paypal_capture_id, 409, 'PayPal sta ancora verificando il pagamento di questo ordine: controllalo su PayPal.');
  if (o.stripe_session_id) {
    let closed;
    try { closed = await pay.stripeExpire(o.stripe_session_id); } catch (e) { throw new OrderOpError(502, `La pagina di pagamento non è stata chiusa: ${e.message}`); }
    need(closed, 409, 'Il cliente ha appena pagato questo ordine: ricarica la pagina.');
  }
  const row = await step(o, ['pending'], { status: 'canceled', canceled_at: now() });
  await event(o.id, actor.id, 'canceled', {});
  return row;
}

// A refund that was asked for and whose end nobody saw (the server died, or the provider did not answer).
const refundStale = o => o.refund_pending_cents != null && Date.now() - Date.parse(o.updated_at) > REFUND_STALE_MS;

// Gives back `cents` of what the customer paid. The amount is reserved on the order first, so two admins at once,
// or a double click, refund once. If the provider says no the reservation is lifted. If it does not answer, the
// money may have moved: the reservation stays, and after two minutes the same amount can be asked for again with
// the same key, which the provider recognises.
async function refund(orderId, cents, actor) {
  const o = await getOrder(orderId);
  need(o.status !== 'refunded', 409, 'Questo ordine è già stato rimborsato.');
  need([...OPEN, 'completed'].includes(o.status), 409, 'Si può rimborsare solo un ordine pagato.');
  paidHere(o.paid_at);
  const done = o.refunded_cents, left = o.amount_cents - done;
  need(left > 0 && Number.isInteger(cents) && cents >= 1 && cents <= left, 400, 'L’importo del rimborso non è valido.');
  const again = refundStale(o);
  need(o.refund_pending_cents == null || again, 409, 'Un rimborso è già in corso: attendi due minuti e ricarica.');
  need(!again || o.refund_pending_cents === cents, 409, 'C’è un rimborso rimasto a metà: riprova con lo stesso importo.');

  // Every refund the provider refused gets a new key next time (it would repeat its "no" for the old one).
  const refused = (await db.select('order_events', { order_id: eq(o.id), type: eq('refund_failed'), select: 'id', limit: '1000' })).length;
  const key = `aerial-refund-${o.id}-${done}-${cents}-${refused}`;
  const mine = { id: eq(o.id), refunded_cents: eq(done), refund_pending_cents: eq(cents) };
  const [held] = await db.update('orders', again ? { ...mine, updated_at: eq(o.updated_at) }
    : { id: eq(o.id), refunded_cents: eq(done), refund_pending_cents: 'is.null', status: inList([...OPEN, 'completed']) }, { refund_pending_cents: cents });
  unchanged(held);

  try {
    if (o.method === 'stripe') await pay.stripeRefund(o.stripe_payment_intent, cents, { orderId: o.id, key, again });
    else await pay.paypalRefund(o.paypal_capture_id, cents, { key });
  } catch (e) {
    // on a repeated request even "we could not ask" leaves the first one unexplained: only a clear no settles it
    if (e.unsure || (again && !e.refused)) {
      console.error('[CRITICAL] refund with an unknown outcome', { order: o.id, cents, key }, e.message);
      throw new OrderOpError(502, 'Non sappiamo se il rimborso è partito. Tra due minuti riprova con lo stesso importo: non verrà fatto due volte.');
    }
    await db.update('orders', mine, { refund_pending_cents: null });
    await event(o.id, actor.id, 'refund_failed', { error: String(e.message).slice(0, 300) });
    throw new OrderOpError(502, `Rimborso non riuscito: ${e.message}`);
  }

  const all = done + cents === o.amount_cents, closes = !all && o.status !== 'completed';
  const [row] = await db.update('orders', mine, {
    refunded_cents: done + cents, refund_pending_cents: null, refunded_at: now(), status: all ? 'refunded' : 'completed', ...(closes ? { completed_at: now() } : {}),
  });
  if (!row) console.error('[CRITICAL] refund made but not saved on the order:', { order: o.id, cents, key });
  await event(o.id, actor.id, 'refunded', { cents });
  if (closes) await event(o.id, actor.id, 'completed', { by: 'refund' });
  return row || { ...o, refunded_cents: done + cents };
}

// One line for the team (ORDER_WEBHOOK_URL). What the customer wrote stays on the site.
const NEWS = {
  delivered: o => `📦 Ordine #${o.number} consegnato: ora tocca al cliente confermare`,
  reopened: o => `⚠️ Ordine #${o.number}: il cliente (${o.epic}) dice che non è finito, il motivo è in chat`,
  completed: o => `✅ Ordine #${o.number}: il cliente (${o.epic}) ha confermato`,
  refunded: (o, cents) => `💸 Ordine #${o.number}: rimborsati ${pay.euros(cents)} €`,
};
const tell = (what, o, site, extra) => pay.notify(`${NEWS[what](o, extra)} → ${site}/admin`);

// ---------- people ----------
async function setRole(actor, userId, role) {
  need(db.isUuid(userId), 400, 'Utente non valido.');
  need(ROLES.includes(role), 400, 'Ruolo non valido.');
  need(userId !== actor.id, 400, 'Non puoi cambiare il tuo stesso ruolo.');
  const [before] = await db.select('profiles', { id: eq(userId), select: 'role', limit: '1' });
  const [row] = await db.update('profiles', { id: eq(userId) }, { role });
  need(row, 404, 'Utente non trovato.');
  await audit(actor.id, 'set_role', userId, { from: before ? before.role : null, to: role });
  return row;
}

async function setBanned(actor, userId, banned) {
  need(db.isUuid(userId), 400, 'Utente non valido.');
  need(userId !== actor.id, 400, 'Non puoi sospendere te stesso.');
  const [row] = await db.update('profiles', { id: eq(userId) }, { banned: !!banned });
  need(row, 404, 'Utente non trovato.');
  await audit(actor.id, 'set_banned', userId, { banned: !!banned });
  return row;
}

// ---------- reading ----------
async function peopleById(ids) {
  const people = {};
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 60) {   // keep the URL short
    const rows = await db.select('profiles', { id: inList(unique.slice(i, i + 60)), select: 'id,email,display_name,epic_name,role' });
    rows.forEach(p => { people[p.id] = p; });
  }
  return people;
}

// When the booster said it was done, and when the order will close by itself if the customer says nothing.
const closing = o => ({
  delivered_at: o.delivered_at || null,
  auto_close_at: o.status === 'delivered' && o.delivered_at ? new Date(Date.parse(o.delivered_at) + AUTO_CLOSE_MS).toISOString() : null,
});

const brief = p => (p ? { id: p.id, email: p.email, display_name: p.display_name } : null);

// The names of the streamers whose links these orders came from.
async function linkNames(orders) {
  const ids = [...new Set(orders.map(o => o.partner_id).filter(Boolean))], names = {};
  for (let i = 0; i < ids.length; i += 60) (await db.select('partners', { id: inList(ids.slice(i, i + 60)), select: 'id,name' })).forEach(p => { names[p.id] = p.name; });
  return names;
}

async function listAdmin({ statuses, q }) {
  const query = { select: '*', order: 'created_at.desc', limit: '150' };
  const wanted = (statuses || []).filter(s => STATUSES.includes(s));
  if (wanted.length) query.status = inList(wanted);
  const orders = await db.select('orders', query);
  const [people, links] = await Promise.all([peopleById(orders.flatMap(o => [o.user_id, o.booster_id])), linkNames(orders)]);
  let out = orders.map(o => ({
    id: o.id, number: o.number, kind: o.kind, title: o.title, details: o.details, amount_cents: o.amount_cents, method: o.method,
    epic: o.epic, status: o.status, created_at: o.created_at, paid_at: o.paid_at || null, ...closing(o),
    refunded_cents: o.refunded_cents || 0, refund_pending_cents: o.refund_pending_cents ?? null, refund_retry: refundStale(o),
    booster_id: o.booster_id, customer: brief(people[o.user_id]), booster: brief(people[o.booster_id]),
    discount_cents: o.discount_cents || 0, link: o.partner_id ? links[o.partner_id] || '?' : null, partner_id: o.partner_id || null,
    source: o.source || null, source_name: o.source_name || null,
  }));
  const needle = String(q || '').trim().toLowerCase();
  if (needle) {
    out = out.filter(o => [`#${o.number}`, o.title, o.epic, o.customer && o.customer.email, o.customer && o.customer.display_name,
      o.booster && o.booster.display_name, o.link, o.source_name].some(v => String(v || '').toLowerCase().includes(needle)));
  }
  return out;
}

async function counts() {
  const rows = await db.select('orders', { select: 'status', limit: '5000' });
  const c = Object.fromEntries(STATUSES.map(s => [s, 0]));
  rows.forEach(r => { if (c[r.status] !== undefined) c[r.status] += 1; });
  return c;
}

async function listUsers({ q, role }) {
  const query = { select: 'id,email,display_name,epic_name,role,banned,created_at', order: 'created_at.desc', limit: '1000' };
  if (ROLES.includes(role)) query.role = eq(role);
  let rows = await db.select('profiles', query);
  const needle = String(q || '').trim().toLowerCase();
  if (needle) rows = rows.filter(u => [u.email, u.display_name, u.epic_name].some(v => String(v || '').toLowerCase().includes(needle)));
  return rows;
}

// Admins can take orders too (a one-person team is both), so they are in the list next to the boosters.
async function listBoosters() {
  return db.select('profiles', { role: inList(WORKERS), banned: eq('false'), select: 'id,display_name,email,role', order: 'display_name.asc', limit: '200' });
}

async function history(orderId) {
  need(db.isUuid(orderId), 400, 'Ordine non valido.');
  const rows = await db.select('order_events', { order_id: eq(orderId), select: 'type,data,actor_id,created_at', order: 'created_at.asc', limit: '200' });
  const people = await peopleById(rows.map(r => r.actor_id));
  return rows.map(r => ({ type: r.type, data: r.data, created_at: r.created_at, actor: r.actor_id ? (people[r.actor_id] || {}).display_name || 'utente' : 'sistema' }));
}

// What a customer sees of their own orders (no payment ids, no internals).
async function listMine(userId) {
  const orders = await db.select('orders', { user_id: eq(userId), select: '*', order: 'created_at.desc', limit: '100' });
  const people = await peopleById(orders.map(o => o.booster_id));
  // a payment page left open is forgotten after an hour, unless PayPal is still checking the payment
  return orders.filter(o => o.status !== 'pending' || o.paypal_capture_id || Date.now() - Date.parse(o.created_at) < 36e5).map(o => ({
    id: o.id, number: o.number, kind: o.kind, title: o.title, amount_cents: o.amount_cents, discount_cents: o.discount_cents || 0, refunded_cents: o.refunded_cents || 0, status: o.status, created_at: o.created_at,
    ...closing(o),
    booster: people[o.booster_id] ? { display_name: people[o.booster_id].display_name } : null,
  }));
}

// What a booster sees: the work, and the player's in-game name. Not the customer's email or the money.
async function listAssigned(boosterId) {
  const orders = await db.select('orders', {
    booster_id: eq(boosterId), status: inList(['assigned', 'active', 'delivered', 'completed', 'refunded']), select: '*', order: 'created_at.desc', limit: '100',
  });
  return orders.map(o => ({ id: o.id, number: o.number, kind: o.kind, title: o.title, details: o.details, epic: o.epic, status: o.status, created_at: o.created_at, ...closing(o) }));
}

module.exports = {
  OrderOpError, STATUSES, ROLES, audit, event,
  create, attachProvider, abandon, markPaid, getOrder, own, start, deliver, confirm, reopen, settle, tell,
  assign, complete, cancel, refund, setRole, setBanned,
  listAdmin, counts, listUsers, listBoosters, history, listMine, listAssigned,
};
