// Orders and users: the rules the admin panel acts through. All database access goes through here.
//
// An order moves   pending → authorized → assigned → (capturing) → active → completed,
// and can be canceled from pending, authorized or assigned. Every step is a conditional update
// ("only if the status is still X"), so two admins clicking at once, or a retried webhook, cannot
// push an order through the same step twice. Money moves only in `capture` and `cancel`.

const db = require('./db.js');
const pay = require('./pay.js');

class OrderOpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const STATUSES = ['pending', 'authorized', 'assigned', 'capturing', 'active', 'completed', 'canceled'];
const ROLES = ['customer', 'booster', 'admin'];
const WORKERS = ['booster', 'admin'];   // roles an order can be assigned to
const now = () => new Date().toISOString();
const eq = v => `eq.${v}`;
const inList = list => `in.(${list.join(',')})`;
const need = (cond, status, message) => { if (!cond) throw new OrderOpError(status, message); };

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
  const [row] = await db.insert('orders', {
    user_id: profile.id, kind: o.kind, title: o.name, details: o.details || {},
    amount_cents: o.cents, method: o.method, epic: o.epic,
  });
  await event(row.id, profile.id, 'created', { method: o.method, amount_cents: o.cents });
  return row;
}

async function attachProvider(id, patch) {
  const [row] = await db.update('orders', { id: eq(id) }, patch);
  return row;
}

// The payment page could not be opened: the order never existed as far as the customer knows.
async function abandon(id) {
  await db.update('orders', { id: eq(id), status: eq('pending') }, { status: 'canceled', canceled_at: now() });
}

// The provider confirmed the hold. Returns the row only on the first time (webhooks are retried).
async function markAuthorized(match, patch) {
  const [row] = await db.update('orders', { ...match, status: eq('pending') }, { status: 'authorized', authorized_at: now(), ...patch });
  if (row) await event(row.id, null, 'authorized', {});
  return row || null;
}

// ---------- admin actions ----------
async function assign(orderId, boosterId, actor) {
  need(db.isUuid(orderId) && db.isUuid(boosterId), 400, 'Scegli un ordine e un booster.');
  const [b] = await db.select('profiles', { id: eq(boosterId), select: 'id,role,banned,display_name', limit: '1' });
  need(b && WORKERS.includes(b.role) && !b.banned, 400, 'Scegli un booster valido.');
  const [row] = await db.update('orders', { id: eq(orderId), status: inList(['authorized', 'assigned']) }, { booster_id: boosterId, status: 'assigned' });
  need(row, 409, 'L’ordine non si può più assegnare: ricarica la pagina.');
  await event(orderId, actor.id, 'assigned', { booster_id: boosterId, booster: b.display_name });
  return row;
}

// Charge the held payment. Only an order with a booster can be charged ("pay only when a booster accepts").
const STALE_CAPTURE_MS = 2 * 60 * 1000;

async function capture(orderId, actor) {
  const o = await getOrder(orderId);
  // "capturing" is the lock taken by whoever is charging right now. It is only taken over when it is
  // stale (the function died mid-charge): the Stripe/PayPal idempotency key makes that retry safe.
  const stale = o.status === 'capturing' && Date.now() - Date.parse(o.updated_at) > STALE_CAPTURE_MS;
  need(o.status === 'assigned' || stale, 409,
    o.status === 'active' || o.status === 'completed' ? 'Questo ordine è già stato incassato.'
      : o.status === 'capturing' ? 'L’incasso è già in corso: attendi qualche secondo e ricarica.'
        : 'L’ordine non è pronto per l’incasso.');
  need(o.booster_id, 409, 'Prima assegna un booster.');
  // Exactly one request can move the order out of this exact state; every other one gets no row back.
  const [locked] = await db.update('orders', { id: eq(o.id), status: eq(o.status), updated_at: eq(o.updated_at) }, { status: 'capturing' });
  need(locked, 409, 'L’ordine è cambiato: ricarica la pagina.');
  try {
    if (o.method === 'stripe') await pay.stripeCapture(o.stripe_payment_intent, o.id);
    else await pay.paypalCapture(o.paypal_authorization_id, o.id);
  } catch (e) {
    await db.update('orders', { id: eq(o.id), status: eq('capturing') }, { status: 'assigned' });
    await event(o.id, actor.id, 'capture_failed', { error: String(e.message).slice(0, 300) });
    throw new OrderOpError(502, `Incasso non riuscito: ${e.message}`);
  }
  const [row] = await db.update('orders', { id: eq(o.id), status: eq('capturing') }, { status: 'active', captured_at: now() });
  if (!row) console.error('[CRITICAL] payment captured but the order was not saved as active:', o.id);
  await event(o.id, actor.id, 'captured', { amount_cents: o.amount_cents });
  return row || { ...o, status: 'active' };
}

// Release the hold: the customer is not charged. Not possible once the money has been taken
// (refund those from the Stripe or PayPal dashboard).
async function cancel(orderId, actor) {
  const o = await getOrder(orderId);
  need(['pending', 'authorized', 'assigned'].includes(o.status), 409, 'Questo ordine non si può più annullare da qui: se è già stato incassato, rimborsalo da Stripe o PayPal.');
  if (o.status !== 'pending') {
    try {
      if (o.method === 'stripe') await pay.stripeCancel(o.stripe_payment_intent);
      else await pay.paypalVoid(o.paypal_authorization_id);
    } catch (e) {
      await event(o.id, actor.id, 'cancel_failed', { error: String(e.message).slice(0, 300) });
      throw new OrderOpError(502, `Il blocco sulla carta non è stato rilasciato: ${e.message}`);
    }
  }
  const [row] = await db.update('orders', { id: eq(o.id), status: inList(['pending', 'authorized', 'assigned']) }, { status: 'canceled', canceled_at: now() });
  need(row, 409, 'L’ordine è cambiato: ricarica la pagina.');
  await event(o.id, actor.id, 'canceled', { was: o.status });
  return row;
}

async function complete(orderId, actor) {
  need(db.isUuid(orderId), 400, 'Ordine non valido.');
  const [row] = await db.update('orders', { id: eq(orderId), status: eq('active') }, { status: 'completed', completed_at: now() });
  need(row, 409, 'Si può completare solo un ordine già incassato.');
  await event(orderId, actor.id, 'completed', {});
  return row;
}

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

const brief = p => (p ? { id: p.id, email: p.email, display_name: p.display_name } : null);

async function listAdmin({ statuses, q }) {
  const query = { select: '*', order: 'created_at.desc', limit: '150' };
  const wanted = (statuses || []).filter(s => STATUSES.includes(s));
  if (wanted.length) query.status = inList(wanted);
  const orders = await db.select('orders', query);
  const people = await peopleById(orders.flatMap(o => [o.user_id, o.booster_id]));
  let out = orders.map(o => ({
    id: o.id, number: o.number, kind: o.kind, title: o.title, details: o.details, amount_cents: o.amount_cents, method: o.method,
    epic: o.epic, status: o.status, created_at: o.created_at, authorized_at: o.authorized_at, captured_at: o.captured_at,
    booster_id: o.booster_id, customer: brief(people[o.user_id]), booster: brief(people[o.booster_id]),
  }));
  const needle = String(q || '').trim().toLowerCase();
  if (needle) {
    out = out.filter(o => [`#${o.number}`, o.title, o.epic, o.customer && o.customer.email, o.customer && o.customer.display_name,
      o.booster && o.booster.display_name].some(v => String(v || '').toLowerCase().includes(needle)));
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
  return orders.filter(o => o.status !== 'pending' || Date.now() - Date.parse(o.created_at) < 36e5).map(o => ({
    id: o.id, number: o.number, kind: o.kind, title: o.title, amount_cents: o.amount_cents, status: o.status, created_at: o.created_at,
    booster: people[o.booster_id] ? { display_name: people[o.booster_id].display_name } : null,
  }));
}

// What a booster sees: the work, and the player's in-game name. Not the customer's email or the money.
async function listAssigned(boosterId) {
  const orders = await db.select('orders', {
    booster_id: eq(boosterId), status: inList(['assigned', 'capturing', 'active', 'completed']), select: '*', order: 'created_at.desc', limit: '100',
  });
  return orders.map(o => ({ id: o.id, number: o.number, kind: o.kind, title: o.title, details: o.details, epic: o.epic, status: o.status, created_at: o.created_at }));
}

module.exports = {
  OrderOpError, STATUSES, ROLES,
  create, attachProvider, abandon, markAuthorized, assign, capture, cancel, complete, setRole, setBanned,
  listAdmin, counts, listUsers, listBoosters, history, listMine, listAssigned,
};
