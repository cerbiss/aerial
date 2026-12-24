// Streamer links: /r/<slug> gives whoever opens it a discount on their first order, whatever it is, and the streamer a
// share of that order. One rule: no discount, no share. So a customer pays a streamer once.
//
// The discount lasts for the visit. The page asks whether to remember it for 30 days (components/landing/LinkNotice.js):
// the cookie also pays the streamer, so it stays longer only for whoever says yes.
//
// Not everybody uses the link: some type the address, some come back on another phone. So the order form asks how the
// customer found us, and a streamer's name typed there counts as the link. When even that fails (name forgotten, or
// misspelt) the admin can give the order to a streamer afterwards: no discount then, only the share.
//
// The last link opened wins. With that yes it is on the profile too, once the visitor has an account, so it follows
// them to another device. What the order gives to whom is copied onto the order when it is made; the totals
// are worked out from the orders each time, so a refund changes them by itself. The money is paid by hand, outside
// the site: partner_payouts only remembers what was sent, and what is due is earned minus sent.
const db = require('./db.js');
const P = require('../../../lib/pricing.js');
const { OrderOpError, audit, event } = require('./orders.js');
const { parseCookies, cookie } = require('./http.js');

const COOKIE = 'aerial_da';
const DAYS = 30, LIFE = DAYS * 864e5;
const VISIT = 864e5;             // a phone can keep a "visit" open for weeks: without a yes, a day at most
const SLUG = /^[a-z0-9][a-z0-9_-]{1,29}$/;
const NAME = /^[\p{L}\p{N} ._'-]{2,40}$/u;
const PAID = ['paid', 'assigned', 'active', 'delivered', 'completed', 'refunded'];
const BOUGHT = PAID.filter(s => s !== 'refunded');   // …without the ones given back in full: as if they had never ordered
// How the customer found us. `link`: from a streamer's link, nothing to ask.
const HOW = ['link', 'streamer', 'social', 'friend', 'search', 'discord', 'again', 'other'];
const NAMED = ['streamer', 'social'];   // the answers that go with a name: needed for the first, optional for the second
const LIMITS = { discount_pct: [1, 30], share_pct: [0, 50], finder_pct: [0, 20] };
const eq = v => `eq.${v}`;
const need = (cond, status, message) => { if (!cond) throw new OrderOpError(status, message); };
const sum = (list, of) => list.reduce((total, x) => total + of(x), 0);

// Before supabase/schema.sql has been run again the tables are not there: then there are no links, and nothing else breaks.
const orNone = none => e => { if (e.status === 404) return none; throw e; };

// ---------- the visitor's side ----------
const fresh = (at, life = LIFE) => at <= Date.now() + 6e4 && Date.now() - at < life;

// The cookie: the link, when it was opened and, once given, the answer to "shall we remember it?" (1 yes, 0 no).
const YES = '1', NO = '0';
const write = (req, slug, at, answer) => cookie(req, COOKIE, [slug, Math.floor(at / 1000), answer].filter(Boolean).join('.'), answer === YES ? (at + LIFE - Date.now()) / 1000 : undefined);

function opened(req) {
  const m = /^([a-z0-9][a-z0-9_-]{1,29})\.(\d{10})(?:\.([01]))?$/.exec(parseCookies(req.headers.cookie)[COOKIE] || '');
  const at = m ? Number(m[2]) * 1000 : NaN;
  return m && fresh(at, m[3] === YES ? LIFE : VISIT) ? { slug: m[1], where: { slug: eq(m[1]) }, at, answer: m[3] } : null;
}

// what /r/<slug> leaves in the browser. Whoever has already answered for this link is not asked again.
function linkCookie(req, slug) {
  const before = opened(req);
  return write(req, slug, Date.now(), before && before.slug === slug ? before.answer : undefined);
}

// The visitor's answer, on the link they opened. Null when there is no link any more.
function answerCookie(req, yes) {
  const c = opened(req);
  return c && write(req, c.slug, c.at, yes ? YES : NO);
}

const find = async where => (await db.select('partners', { ...where, active: eq('true'), select: '*', limit: '1' }).catch(orNone([])))[0];

// The privacy notice says the link stays on the account for 30 days. Run when the admin panel is opened.
async function forget() {
  try { await db.update('profiles', { partner_at: `lt.${new Date(Date.now() - LIFE).toISOString()}` }, { partner_id: null, partner_at: null }); }
  catch (e) { console.error('[partners] forget', e.message); }
}

// The discount is for the first order. Two payment pages opened side by side can both have it: nothing worth stopping.
const hasBought = async id => (await db.select('orders', { user_id: eq(id), status: `in.(${BOUGHT.join(',')})`, select: 'id', limit: '1' })).length > 0;

// The link in force for this visitor: { partner, at, own, used, ask, toKeep }, or null. `own`: it is their own link, which
// gives them nothing. `used`: they have ordered before, so it gives them nothing either; said only right after opening
// a link. `ask`: they have not said yet whether to remember it. `toKeep`: they said yes, and it is not on their
// profile yet.
async function dealFor(req, profile) {
  const keptAt = profile && profile.partner_id ? Date.parse(profile.partner_at) : NaN;
  const kept = fresh(keptAt) ? { where: { id: eq(profile.partner_id) }, at: keptAt } : null;
  let mineToo = null;
  for (const c of [opened(req), kept].filter(Boolean).sort((a, b) => b.at - a.at)) {
    const partner = await find(c.where);
    if (!partner) continue;
    const own = Boolean(profile && partner.user_id === profile.id), already = Boolean(kept && partner.id === profile.partner_id);
    const deal = { partner, at: c.at, own, used: false, ask: !own && !already && c.answer === undefined, toKeep: c !== kept && c.answer === YES && !(already && c.at === keptAt) };
    if (!own && profile && await hasBought(profile.id)) return c !== kept && fresh(c.at, VISIT) ? { ...deal, used: true, ask: false, toKeep: false } : null;
    if (!own) return deal;
    mineToo = mineToo || deal;
  }
  return mineToo;
}

// "Räged", "@raged", "raged ttv"? The first two and the pasted link are Raged; the last is not, and that is fine.
const keyOf = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^.*\/r\//, '').replace(/[/?#].*$/, '').replace(/[^a-z0-9]/g, '');

// The streamer somebody typed, as a deal made now. Two streamers with the same name: only the address tells them apart.
async function named(text, profile) {
  const key = keyOf(String(text || '').slice(0, 200));
  if (key.length < 2) return null;
  const known = await db.all('partners', { active: eq('true'), select: '*', order: 'id.asc' }).catch(orNone([]));
  const byLink = known.filter(p => keyOf(p.slug) === key), byName = known.filter(p => keyOf(p.name) === key);
  const partner = byLink.length === 1 ? byLink[0] : byName.length === 1 ? byName[0] : null;
  if (!partner) return null;
  const own = partner.user_id === profile.id;
  return { partner, at: Date.now(), own, used: !own && await hasBought(profile.id), ask: false, toKeep: false };
}

const publicDeal = d => (d ? { name: d.partner.name, pct: d.partner.discount_pct, own: d.own, ...(d.used ? { used: true } : {}), ...(d.ask ? { ask: true } : {}) } : null);

// Keeps the link on the account, for whoever wants it remembered. Failing here costs nothing: the cookie still has it.
async function keep(userId, deal) {
  if (!db.isUuid(userId) || !deal || deal.own || !deal.toKeep) return;
  try { await db.update('profiles', { id: eq(userId) }, { partner_id: deal.partner.id, partner_at: new Date(deal.at).toISOString() }); }
  catch (e) { console.error('[partners] keep', e.message); }
}

// Who earns what on an order of `buyerId` that comes from streamer `p`, as the columns of the order. Whoever brought `p`
// in earns even if their own link is switched off: to end that, take them out of "Portato da".
async function termsOf(p, buyerId) {
  const boss = p.brought_by && p.finder_pct ? (await db.select('partners', { id: eq(p.brought_by), select: 'id,user_id', limit: '1' }))[0] : null;
  const finder = boss && boss.user_id !== buyerId ? boss : null;   // nobody earns on their own orders
  return { partner_id: p.id, partner_pct: p.share_pct, finder_id: finder ? finder.id : null, finder_pct: finder ? p.finder_pct : null };
}

// The customer's answer to "how did you find us": { how, name }. Every order needs one.
function answerOf(from) {
  need(from && typeof from === 'object', 409, 'Il sito è stato aggiornato: ricarica la pagina.');   // a tab from before the question existed
  const { how } = from, name = String(from.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  need(HOW.includes(how), 400, 'Dicci come ci hai trovato.');
  need(how !== 'streamer' || name, 400, 'Scrivi il nome dello streamer.');
  return { how, name: NAMED.includes(how) ? name : '' };
}

// Before an order is made: writes on it how the customer found us and, if a streamer sent them, takes the discount off
// and notes who earns what. What the customer says counts more than the link: it is their choice whom to support.
async function applyTo(order, req, profile, from) {
  const { how, name } = answerOf(from);
  const deal = how === 'link' ? await dealFor(req, profile) : name ? await named(name, profile) : null;
  const good = deal && !deal.own && !deal.used ? deal : null;
  need(how !== 'link' || good, 409, 'Lo sconto del link non vale più: ricarica la pagina.');
  order.source = { source: how, source_name: name || null };
  if (!good) return;
  const list = order.cents;
  order.cents = P.off(list, good.partner.discount_pct);
  order.link = { discount_cents: list - order.cents, ...await termsOf(good.partner, profile.id) };
  await keep(profile.id, good);
}

// The admin gives an order to a streamer (or to nobody) after the fact: the customer paid full price, so there is no
// discount to undo, and the database lets these orders, and only these, change hands.
async function attach(b, actor) {
  need(db.isUuid(b.order_id), 400, 'Ordine non valido.');
  const [o] = await db.select('orders', { id: eq(b.order_id), select: 'id,user_id,status,discount_cents,partner_id', limit: '1' });
  need(o, 404, 'Ordine non trovato.');
  need(PAID.includes(o.status) && !o.discount_cents, 409, 'Questo ordine è già legato al link con cui è stato fatto.');
  const p = b.partner_id ? await get(b.partner_id) : null;
  need(!p || p.user_id !== o.user_id, 400, 'Uno streamer non guadagna sui propri ordini.');
  const terms = p ? await termsOf(p, o.user_id) : { partner_id: null, partner_pct: null, finder_id: null, finder_pct: null };
  const [row] = await db.update('orders', { id: eq(o.id), discount_cents: 'eq.0' }, terms);
  need(row, 409, 'L’ordine è cambiato: ricarica la pagina.');
  await event(o.id, actor.id, 'attached', { name: p ? p.name : null });
}

// ---------- what each one earned ----------
const COLUMNS = 'id,user_id,number,title,status,created_at,amount_cents,refunded_cents,partner_id,partner_pct,finder_id,finder_pct';

// An order gives up to two shares: to the streamer of the link and to whoever brought that streamer.
const sharesOf = o => [
  { partner_id: o.partner_id, role: 'link', cents: P.shareOf(o, o.partner_pct) },
  ...(o.finder_id ? [{ partner_id: o.finder_id, role: 'finder', cents: P.shareOf(o, o.finder_pct) }] : []),
];

// …without their own orders: the account may have been tied to the link after they ordered from it.
const earnsOn = (p, o) => !p.user_id || o.user_id !== p.user_id;

function totals(p, orders, payouts) {
  const mine = orders.filter(o => o.status !== 'refunded' && earnsOn(p, o)).flatMap(o => sharesOf(o).filter(s => s.partner_id === p.id).map(s => ({ ...s, done: o.status === 'completed' })));
  const earned = sum(mine.filter(s => s.done), s => s.cents), paid = sum(payouts, x => x.cents);
  return {
    orders: mine.filter(s => s.role === 'link').length,
    coming_cents: sum(mine.filter(s => !s.done), s => s.cents),   // paid for, not finished yet
    earned_cents: earned, paid_cents: paid, due_cents: earned - paid,   // below zero after a refund on something already paid out
  };
}

const paidOrders = where => db.all('orders', { ...where, status: `in.(${PAID.join(',')})`, select: COLUMNS, order: 'number.asc' });
const payoutsOf = where => db.all('partner_payouts', { ...where, select: 'id,partner_id,n,cents,undoes,created_at', order: 'id.asc' }).then(rows => rows.reverse());   // newest first

const payoutList = rows => {
  const undone = new Set(rows.map(x => x.undoes).filter(Boolean));
  return rows.filter(x => !x.undoes).map(x => ({ id: x.id, cents: x.cents, created_at: x.created_at, undone: undone.has(x.id) }));
};

// The streamer's own page: the link, the totals and the orders, without anything about the customers.
async function mine(profile) {
  const [p] = await db.select('partners', { user_id: eq(profile.id), select: '*', limit: '1' }).catch(orNone([]));
  if (!p) return null;
  const [direct, brought, payouts, team] = await Promise.all([
    paidOrders({ partner_id: eq(p.id) }), paidOrders({ finder_id: eq(p.id) }), payoutsOf({ partner_id: eq(p.id) }),
    db.select('partners', { brought_by: eq(p.id), select: 'id,name,active,finder_pct', order: 'name.asc', limit: '200' }),
  ]);
  const orders = [...direct, ...brought].filter(o => earnsOn(p, o)).sort((a, b) => b.number - a.number), recent = orders.slice(0, 30);
  const others = [...new Set(recent.map(o => o.partner_id).filter(id => id !== p.id))];
  const via = others.length ? Object.fromEntries((await db.select('partners', { id: `in.(${others.join(',')})`, select: 'id,name' })).map(x => [x.id, x.name])) : {};
  return {
    name: p.name, slug: p.slug, active: p.active, discount_pct: p.discount_pct, share_pct: p.share_pct, ...totals(p, orders, payouts),
    team: team.filter(x => x.active).map(x => ({ name: x.name, pct: x.finder_pct })),
    recent: recent.map(o => ({
      number: o.number, title: o.title, created_at: o.created_at, state: o.status === 'completed' || o.status === 'refunded' ? o.status : 'coming',
      cents: o.status === 'refunded' ? 0 : sharesOf(o).find(s => s.partner_id === p.id).cents, via: o.partner_id === p.id ? null : via[o.partner_id] || '?',
    })),
    payouts: payoutList(payouts).filter(x => !x.undone).slice(0, 12),
  };
}

// ---------- the admin's side ----------
async function list() {
  const [partners, orders, payouts] = await Promise.all([
    db.all('partners', { select: '*', order: 'created_at.asc,id.asc' }), paidOrders({ partner_id: 'not.is.null' }), payoutsOf({}),
  ]);
  const ids = partners.map(p => p.user_id).filter(Boolean), people = {};
  for (let i = 0; i < ids.length; i += 60) (await db.select('profiles', { id: `in.(${ids.slice(i, i + 60).join(',')})`, select: 'id,email' })).forEach(u => { people[u.id] = u.email; });
  return partners.map(p => {
    const sent = payouts.filter(x => x.partner_id === p.id);
    return {
      id: p.id, slug: p.slug, name: p.name, email: people[p.user_id] || '', brought_by: p.brought_by, active: p.active,
      discount_pct: p.discount_pct, share_pct: p.share_pct, finder_pct: p.finder_pct, ...totals(p, orders, sent), payouts: payoutList(sent).slice(0, 12),
    };
  });
}

// For the admin's "who sent this customer" menu.
const names = () => db.all('partners', { select: 'id,name,active', order: 'name.asc,id.asc' }).catch(orNone([]));

async function get(id) {
  need(db.isUuid(id), 400, 'Streamer non valido.');
  const [p] = await db.select('partners', { id: eq(id), select: '*', limit: '1' });
  need(p, 404, 'Streamer non trovato.');
  return p;
}

// What the form sends, checked. `self` is the row being changed, if there is one.
async function fields(b, self) {
  const name = String(b.name || '').trim(), email = String(b.email || '').trim().toLowerCase();
  need(NAME.test(name), 400, 'Il nome può avere lettere, numeri e spazi (da 2 a 40 caratteri).');
  const out = { name, user_id: null, brought_by: null };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    need(Number.isInteger(b[key]) && b[key] >= min && b[key] <= max, 400, 'Percentuali non valide: sconto da 1 a 30, quota fino a 50, quota a chi l’ha portato fino a 20.');
    out[key] = b[key];
  }
  if (email) {
    const [u] = await db.select('profiles', { email: eq(email), select: 'id', limit: '1' });
    need(u, 404, 'Nessun account con questa email: prima lo streamer deve registrarsi sul sito.');
    const [taken] = await db.select('partners', { user_id: eq(u.id), select: 'id', limit: '1' });
    need(!taken || (self && taken.id === self.id), 409, 'Questo account ha già un link.');
    out.user_id = u.id;
  }
  if (b.brought_by) {
    need(!self || b.brought_by !== self.id, 400, 'Uno streamer non può aver portato sé stesso.');
    out.brought_by = (await get(b.brought_by)).id;
  }
  return out;
}

async function create(b, actor) {
  const slug = String(b.slug || '').trim().toLowerCase();
  need(SLUG.test(slug), 400, 'Il link può avere lettere senza accenti, numeri, - e _ (da 2 a 30 caratteri).');
  const row = await fields(b, null);
  const [taken] = await db.select('partners', { slug: eq(slug), select: 'id', limit: '1' });
  need(!taken, 409, 'Questo link esiste già: scegline un altro.');
  const [made] = await db.insert('partners', { slug, ...row }).catch(e => { need(e.status !== 409, 409, 'Questo link esiste già: scegline un altro.'); throw e; });
  await audit(actor.id, 'partner_create', made.id, { slug, ...row });
  return made;
}

// The address of a link never changes: it is already in the streamer's videos.
async function update(b, actor) {
  const p = await get(b.partner_id), patch = await fields(b, p);
  await db.update('partners', { id: eq(p.id) }, patch);
  await audit(actor.id, 'partner_update', p.id, patch);
}

async function setActive(b, actor) {
  const p = await get(b.partner_id), active = b.active === true;
  await db.update('partners', { id: eq(p.id) }, { active });
  await audit(actor.id, 'partner_active', p.id, { active });
}

// `n` is unique for each streamer: of two requests at the same moment the database keeps one.
async function addPayout(partnerId, rows, row, actor) {
  try { await db.insert('partner_payouts', { partner_id: partnerId, n: rows.length ? rows[0].n + 1 : 1, actor_id: actor.id, ...row }); }
  catch (e) { need(e.status !== 409, 409, 'Questo pagamento è già stato segnato: ricarica la pagina.'); throw e; }
}

async function pay(b, actor) {
  const p = await get(b.partner_id);
  const [direct, brought, sent] = await Promise.all([paidOrders({ partner_id: eq(p.id) }), paidOrders({ finder_id: eq(p.id) }), payoutsOf({ partner_id: eq(p.id) })]);
  const { due_cents: due, paid_cents: paid } = totals(p, [...direct, ...brought], sent);
  need(b.paid_cents === paid, 409, 'I pagamenti di questo streamer sono cambiati: controlla l’elenco e riprova.');   // the first try had worked, or another admin was faster
  need(Number.isInteger(b.cents) && b.cents >= 1 && b.cents <= due, 400, 'L’importo non è valido: non può superare quello da pagare.');
  await addPayout(p.id, sent, { cents: b.cents }, actor);
}

async function undoPayout(b, actor) {
  need(Number.isInteger(b.payout_id), 400, 'Pagamento non valido.');
  const [x] = await db.select('partner_payouts', { id: eq(b.payout_id), select: '*', limit: '1' });
  need(x && !x.undoes, 404, 'Pagamento non trovato.');
  const sent = await payoutsOf({ partner_id: eq(x.partner_id) });
  need(!sent.some(y => y.undoes === x.id), 409, 'Questo pagamento è già stato annullato.');
  await addPayout(x.partner_id, sent, { cents: -x.cents, undoes: x.id }, actor);
}

module.exports = {
  COOKIE, SLUG, LIFE, HOW, linkCookie, answerCookie, find, dealFor, named, publicDeal, keep, forget, applyTo, attach, names,
  mine, list, create, update, setActive, pay, undoPayout,
};
