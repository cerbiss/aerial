// An in-memory stand-in for Supabase (Auth + the PostgREST subset the app uses), installed as
// global.fetch. Anything that is not a Supabase URL goes to `fake.other` (Stripe, PayPal, Discord…).
// It is as strict as the real thing about the things the app can get wrong: the apikey header, bearer
// tokens, filters that must match, and "update where status is still X" returning no row when it isn't.
const crypto = require('node:crypto');

const SUPABASE_URL = 'https://fake.supabase.co';
const PUBLISHABLE = 'sb_publishable_test';
const SECRET = 'sb_secret_test';

const res = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data, text: async () => JSON.stringify(data) });

// What orders_guard refuses in the real database (supabase/schema.sql), so a test cannot pass on a step that would fail there.
const STEPS = {
  pending: ['paid', 'canceled'], paid: ['assigned', 'completed', 'refunded'], assigned: ['active', 'completed', 'refunded'],
  active: ['delivered', 'assigned', 'completed', 'refunded'], delivered: ['active', 'completed', 'refunded'], completed: ['refunded'],
};
const OLD_STEPS = { pending: ['paid', 'authorized', 'canceled'], authorized: ['assigned', 'canceled'], assigned: ['capturing', 'canceled'], capturing: ['active', 'assigned'], active: ['completed'] };
function guard(was, will) {
  if (['user_id', 'amount_cents', 'currency', 'method', 'kind', 'discount_cents'].some(k => will[k] !== was[k])) return 'never change';
  if (was.discount_cents > 0 && Object.keys(NO_LINK).some(k => will[k] !== was[k])) return 'the link an order came from never changes';
  if (was.paid_at && will.paid_at !== was.paid_at) return 'the moment of payment never changes';
  if (will.refunded_cents < was.refunded_cents || will.refunded_cents > will.amount_cents) return 'the refunded amount only grows';
  if (!will.paid_at && (['paid', 'delivered', 'refunded'].includes(will.status) || will.refunded_cents > 0)) return `${will.status} needs a payment`;
  if (will.status === 'refunded' && will.refunded_cents !== will.amount_cents) return 'refunded means that the whole amount went back';
  if (will.refund_pending_cents != null && !(will.refund_pending_cents >= 1 && will.refund_pending_cents <= will.amount_cents - will.refunded_cents)) return 'violates check constraint';
  if (will.status !== was.status && !((was.paid_at ? STEPS : OLD_STEPS)[was.status] || []).includes(will.status)) return `an order cannot go from ${was.status} to ${will.status}`;
  return null;
}
const REFUND_COLUMNS = ['paid_at', 'delivered_at', 'refunded_cents', 'refund_pending_cents', 'refunded_at', 'paypal_capture_id'];
const NO_REFUND = { refunded_cents: 0, refund_pending_cents: null, refunded_at: null, paid_at: null, delivered_at: null, paypal_capture_id: null };

const NO_LINK = { discount_cents: 0, partner_id: null, partner_pct: null, finder_id: null, finder_pct: null };   // what a streamer link writes on an order
// the unique columns and the checks of the streamer tables (supabase/schema.sql)
const UNIQUE = { partners: [['slug'], ['user_id']], partner_payouts: [['partner_id', 'n'], ['undoes']] };
const VALID = {
  partners: r => /^[a-z0-9][a-z0-9_-]{1,29}$/.test(r.slug) && r.name.length >= 2 && r.discount_pct >= 1 && r.discount_pct <= 30 && r.share_pct >= 0 && r.share_pct <= 50
    && r.finder_pct >= 0 && r.finder_pct <= 20 && r.brought_by !== r.id,
  partner_payouts: r => r.n >= 1 && r.cents !== 0 && (r.undoes === null) === (r.cents > 0),
};
const clash = (table, rows, row) => (UNIQUE[table] || []).some(cols => rows.some(r => r !== row && cols.every(c => row[c] != null && r[c] === row[c])));

class FakeSupabase {
  constructor({ confirmEmails = true } = {}) {
    this.confirmEmails = confirmEmails;
    this.users = new Map();      // id → { id, email, password, confirmed, meta }
    this.access = new Map();     // access token → user id
    this.refresh = new Map();    // refresh token → user id
    this.pair = new Map();       // access token → the refresh token issued with it (one session)
    this.tables = { profiles: [], orders: [], order_events: [], audit_log: [], order_messages: [], order_reads: [], partners: [], partner_payouts: [] };
    this.seq = { partner_payouts: 0, orders: 0, order_events: 0, audit_log: 0, order_messages: 0, token: 0 };
    this.limits = new Map();     // rate_limit_hit counters: key → { count, reset }
    this.refuseForwarded = false; // true: Supabase refuses calls that carry sb-forwarded-for (switch off / wrong key)
    this.rpcMissing = false;     // true: the shared limiter is "not installed" (the site falls back to memory)
    this.oldOrders = false;      // true: the orders table has not got the refund columns yet
    this.noSource = false;       // true: nor the columns for how the customer found us
    this.mail = [];              // recover / signup emails "sent"
    this.authCalls = [];         // every call to /auth/v1: { path, apikey, forwardedFor, bearer }
    this.calls = [];             // every non-Supabase request: { url, init }
    this.other = async () => res(404, { error: 'unmocked' });
  }

  install() {
    process.env.SUPABASE_URL = SUPABASE_URL;
    process.env.SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE;
    process.env.SUPABASE_SECRET_KEY = SECRET;
    global.fetch = (url, init = {}) => this.fetch(String(url), init);
    return this;
  }

  // ---------- test helpers ----------
  addUser({ email, password = 'correct horse 1', role = 'customer', confirmed = true, name, banned = false } = {}) {
    const id = crypto.randomUUID();
    this.users.set(id, { id, email, password, confirmed, meta: { display_name: name || email.split('@')[0] } });
    this.tables.profiles.push({ id, email, display_name: name || email.split('@')[0], epic_name: null, role, banned, partner_id: null, partner_at: null, created_at: new Date().toISOString() });
    return id;
  }
  profile(id) { return this.tables.profiles.find(p => p.id === id); }
  order(id) { return this.tables.orders.find(o => o.id === id); }
  addOrder(o) {
    const row = {
      id: crypto.randomUUID(), number: ++this.seq.orders, kind: 'boost', title: 'Boost di prova', details: {}, amount_cents: 1440, currency: 'eur',
      method: 'stripe', epic: 'Player One', status: 'paid', booster_id: null, stripe_session_id: null, stripe_payment_intent: 'pi_test_1',
      paypal_order_id: null, completed_at: null, canceled_at: null, ...NO_REFUND, ...NO_LINK,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...o,
    };
    if (!('paid_at' in o) && !['pending', 'canceled'].includes(row.status)) row.paid_at = row.created_at;
    this.tables.orders.push(row);
    return row;
  }
  addPartner(p) {   // a streamer link
    const row = { id: crypto.randomUUID(), user_id: null, brought_by: null, discount_pct: 5, share_pct: 15, finder_pct: 5, active: true, created_at: new Date().toISOString(), ...p };
    this.tables.partners.push(row);
    return row;
  }
  events(orderId) { return this.tables.order_events.filter(e => e.order_id === orderId).map(e => e.type); }
  addMessage(orderId, senderId, body, at = new Date().toISOString()) {
    const row = { id: ++this.seq.order_messages, order_id: orderId, sender_id: senderId, body, created_at: at };
    this.tables.order_messages.push(row);
    return row;
  }
  token(userId) {   // a ready-made session for a user (what a cookie would carry)
    const at = `at_${++this.seq.token}`, rt = `rt_${++this.seq.token}`;
    this.access.set(at, userId); this.refresh.set(rt, userId); this.pair.set(at, rt);
    return { at, rt, cookie: `aerial_at=${at}; aerial_rt=${rt}` };
  }

  // ---------- routing ----------
  async fetch(url, init) {
    if (!url.startsWith(SUPABASE_URL)) { this.calls.push({ url, init }); return this.other(url, init); }
    const u = new URL(url);
    if (u.pathname.startsWith('/auth/v1/')) return this.auth(u, init);
    if (u.pathname.startsWith('/rest/v1/')) return this.rest(u, init);
    return res(404, { message: 'no such route' });
  }

  // ---------- GoTrue ----------
  session(user) {
    const s = this.token(user.id);
    return { access_token: s.at, refresh_token: s.rt, expires_in: 3600, token_type: 'bearer', user: this.authUser(user) };
  }
  authUser(u) { return { id: u.id, email: u.email, email_confirmed_at: u.confirmed ? '2026-01-01T00:00:00Z' : null, user_metadata: u.meta }; }
  bearer(init) { const a = (init.headers || {}).Authorization || ''; return a.startsWith('Bearer ') ? this.access.get(a.slice(7)) : null; }

  async auth(u, init) {
    const sent = init.headers || {};
    this.authCalls.push({ path: u.pathname, apikey: sent.apikey, forwardedFor: sent['sb-forwarded-for'], bearer: !!sent.Authorization });
    if (sent.apikey !== PUBLISHABLE && !(sent.apikey === SECRET && process.env.SUPABASE_FORWARD_IP === '1')) return res(401, { msg: 'No API key found in request' });
    if (this.refuseForwarded && sent['sb-forwarded-for']) return res(401, { msg: 'Forwarding is not enabled' });
    const body = init.body ? JSON.parse(init.body) : {};
    const route = u.pathname.slice('/auth/v1'.length), method = init.method || 'GET';
    if (route === '/signup') {
      if (!body.password || body.password.length < 8) return res(422, { error_code: 'weak_password', msg: 'Password should be at least 8 characters.' });
      if ([...this.users.values()].some(x => x.email === body.email)) return res(422, { error_code: 'user_already_exists', msg: 'User already registered' });
      const id = this.addUser({ email: body.email, password: body.password, confirmed: !this.confirmEmails, name: (body.data || {}).display_name });
      this.mail.push({ type: 'signup', to: body.email, redirect: u.searchParams.get('redirect_to') });
      const user = this.users.get(id);
      return res(200, this.confirmEmails ? this.authUser(user) : this.session(user));
    }
    if (route === '/token') {
      const grant = u.searchParams.get('grant_type');
      if (grant === 'password') {
        const user = [...this.users.values()].find(x => x.email === body.email && x.password === body.password);
        if (!user) return res(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        if (!user.confirmed) return res(400, { error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
        return res(200, this.session(user));
      }
      if (grant === 'refresh_token') {
        const id = this.refresh.get(body.refresh_token);
        if (!id) return res(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
        this.refresh.delete(body.refresh_token);   // refresh tokens rotate
        return res(200, this.session(this.users.get(id)));
      }
    }
    if (route === '/user') {
      const id = this.bearer(init);
      if (!id) return res(401, { error_code: 'bad_jwt', msg: 'invalid JWT' });
      const user = this.users.get(id);
      if (method === 'PUT') {
        if (!body.password || body.password.length < 8) return res(422, { error_code: 'weak_password', msg: 'weak' });
        user.password = body.password;
      }
      return res(200, this.authUser(user));
    }
    if (route === '/logout') {
      const a = (init.headers || {}).Authorization || '';
      const current = a.slice(7), owner = this.access.get(current);
      if (u.searchParams.get('scope') === 'others') {   // every other session of this account, not the one calling
        for (const [tok, id] of [...this.access]) {
          if (id !== owner || tok === current) continue;
          this.access.delete(tok); this.refresh.delete(this.pair.get(tok));
        }
        return res(204, null);
      }
      this.access.delete(current);
      return res(204, null);
    }
    if (route === '/recover') { this.mail.push({ type: 'recover', to: body.email, redirect: u.searchParams.get('redirect_to') }); return res(200, {}); }
    return res(404, { msg: 'no such route' });
  }

  // ---------- PostgREST ----------
  match(row, params) {
    for (const [col, spec] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(col)) continue;
      const dot = spec.indexOf('.'), op = spec.slice(0, dot), val = spec.slice(dot + 1);
      const cell = row[col] === null || row[col] === undefined ? 'null' : String(row[col]);
      if (op === 'eq') { if (cell !== val) return false; }
      else if (op === 'in') { if (!val.slice(1, -1).split(',').includes(cell)) return false; }
      else if (op === 'gt') { if (row[col] === null || row[col] === undefined || !(Number(cell) > Number(val))) return false; }
      else if (op === 'lt') { if (row[col] == null || !(Date.parse(cell) < Date.parse(val))) return false; }   // used on timestamps
      else if (spec === 'not.is.null') { if (row[col] == null) return false; }
      else if (op === 'is') { if (val !== 'null') throw new Error(`fake supabase: is.${val}`); if (row[col] != null) return false; }
      else throw new Error(`fake supabase: unsupported filter ${col}=${spec}`);
    }
    return true;
  }
  project(row, select) {
    if (!select || select === '*') return { ...row };
    return Object.fromEntries(select.split(',').map(c => [c, row[c]]));
  }

  async rest(u, init) {
    const key = (init.headers || {}).apikey;
    if (key !== SECRET) return res(401, { message: 'Invalid API key' });
    const table = u.pathname.slice('/rest/v1/'.length);
    if (table === 'rpc/rate_limit_hit') {
      if (this.rpcMissing) return res(404, { code: 'PGRST202', message: 'Could not find the function public.rate_limit_hit' });
      const a = JSON.parse(init.body), t = Date.now();
      let b = this.limits.get(a.p_key);
      if (!b || t >= b.reset) { b = { count: 0, reset: t + a.p_window_seconds * 1000 }; this.limits.set(a.p_key, b); }
      b.count += 1;
      return res(200, [{ allowed: b.count <= a.p_max, retry_after: Math.max(1, Math.ceil((b.reset - t) / 1000)) }]);
    }
    const rows = this.tables[table];
    if (!rows) return res(404, { message: `relation "${table}" does not exist` });
    const method = init.method || 'GET', params = [...u.searchParams], prefer = (init.headers || {}).Prefer || '';
    const select = u.searchParams.get('select');
    const out = list => res(prefer.includes('return=representation') ? 201 : 204, prefer.includes('return=representation') ? list.map(r => this.project(r, select)) : null);

    if (table === 'orders' && this.oldOrders) {
      const sent = [...Object.keys(init.body ? JSON.parse(init.body) : {}), ...u.searchParams.keys()].find(k => REFUND_COLUMNS.includes(k));
      if (sent) return res(400, { code: 'PGRST204', message: `Could not find the '${sent}' column of 'orders' in the schema cache` });
    }

    if (table === 'orders' && this.noSource && init.body && 'source' in JSON.parse(init.body)) return res(400, { code: 'PGRST204', message: "Could not find the 'source' column of 'orders' in the schema cache" });

    if (method === 'GET') {
      let list = rows.filter(r => this.match(r, params));
      const order = u.searchParams.get('order');
      if (order) {
        const [col, dir] = order.split('.');
        list = [...list].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1));
      }
      const from = Number(u.searchParams.get('offset') || 0);
      if (u.searchParams.get('limit')) list = list.slice(from, from + Number(u.searchParams.get('limit')));
      else if (from) list = list.slice(from);
      return res(200, list.map(r => this.project(r, select)));
    }
    if (method === 'POST') {
      const input = JSON.parse(init.body), made = [];
      for (const raw of Array.isArray(input) ? input : [input]) {
        if (table === 'profiles' && rows.some(p => p.id === raw.id)) { if (prefer.includes('ignore-duplicates')) continue; return res(409, { message: 'duplicate key' }); }
        const keys = prefer.includes('merge-duplicates') ? u.searchParams.get('on_conflict').split(',') : null;
        const old = keys && rows.find(r => keys.every(k => r[k] === raw[k]));
        if (old) { made.push(Object.assign(old, raw)); continue; }
        const now = new Date().toISOString();
        let row;
        if (table === 'profiles') row = { epic_name: null, display_name: '', role: 'customer', banned: false, created_at: now, ...raw };
        else if (table === 'orders') {
          if (!this.profile(raw.user_id)) return res(409, { message: 'violates foreign key constraint' });
          if (!(raw.amount_cents >= 50)) return res(400, { message: 'violates check constraint' });
          row = { id: crypto.randomUUID(), number: ++this.seq.orders, details: {}, currency: 'eur', status: 'pending', booster_id: null, stripe_session_id: null,
            stripe_payment_intent: null, paypal_order_id: null, completed_at: null, canceled_at: null, ...NO_REFUND, ...NO_LINK, created_at: now, updated_at: now, ...raw };
          if ((row.partner_id === null) !== (row.partner_pct === null) || (row.finder_id === null) !== (row.finder_pct === null) || (!row.partner_id && row.discount_cents)) return res(400, { message: 'violates check constraint' });
        } else if (table === 'order_messages') {
          if (!this.order(raw.order_id)) return res(409, { message: 'violates foreign key constraint' });
          if (!raw.body || [...raw.body].length > 1000) return res(400, { message: 'violates check constraint' });
          row = { id: ++this.seq.order_messages, sender_id: null, created_at: now, ...raw };
        } else if (table === 'order_reads') {
          if (rows.some(r => r.order_id === raw.order_id && r.user_id === raw.user_id)) return res(409, { message: 'duplicate key' });
          row = { last_id: 0, ...raw };
        } else if (UNIQUE[table]) {
          row = table === 'partners' ? { id: crypto.randomUUID(), user_id: null, brought_by: null, discount_pct: 5, share_pct: 15, finder_pct: 5, active: true, created_at: now, ...raw }
            : { id: ++this.seq[table], undoes: null, actor_id: null, created_at: now, ...raw };
          if (!VALID[table](row)) return res(400, { message: 'violates check constraint' });
          if (clash(table, rows, row)) return res(409, { message: 'duplicate key' });
        } else row = { id: ++this.seq[table], data: {}, created_at: now, actor_id: null, ...raw };
        rows.push(row); made.push(row);
      }
      return out(made);
    }
    if (method === 'PATCH') {
      const hit = rows.filter(r => this.match(r, params));
      const patch = JSON.parse(init.body);
      const no = table === 'orders' && hit.map(r => guard(r, { ...r, ...patch })).find(Boolean);
      if (no) return res(400, { code: 'P0001', message: `orders: ${no}` });
      if (table === 'partner_payouts') return res(403, { message: 'permission denied for table partner_payouts' });
      if (UNIQUE[table] && hit.some(r => !VALID[table]({ ...r, ...patch }))) return res(400, { message: 'violates check constraint' });
      if (UNIQUE[table] && hit.some(r => clash(table, rows.filter(x => x !== r), { ...r, ...patch }))) return res(409, { message: 'duplicate key' });
      hit.forEach(r => Object.assign(r, patch, table === 'orders' ? { updated_at: new Date().toISOString() } : {}));
      return out(hit);
    }
    return res(405, { message: 'method not allowed' });
  }
}

module.exports = { FakeSupabase, res, SUPABASE_URL };
