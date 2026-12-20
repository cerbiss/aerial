// Accounts, roles, checkout-with-account, the webhook and the admin order flow, against a fake Supabase.
// Run: node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { FakeSupabase, res } = require('./fake-supabase.js');

process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_t';
process.env.PAYPAL_CLIENT_ID = 'id'; process.env.PAYPAL_CLIENT_SECRET = 'secret';
process.env.ORDER_WEBHOOK_URL = 'https://discord.test/hook';

const auth = require('../server/api/auth.js');
const account = require('../server/api/account.js');
const admin = require('../server/api/admin.js');
const checkout = require('../server/api/checkout.js');
const webhook = require('../server/api/stripe-webhook.js');
const paypalReturn = require('../server/api/paypal-return.js');

function mockRes() {
  return { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
}
async function call(handler, { method = 'GET', url = '/', body, cookie, csrf = true, host = 'aerial.test' } = {}) {
  const r = mockRes();
  const headers = { host, ...(cookie ? { cookie } : {}), ...(csrf && method !== 'GET' ? { 'x-requested-with': 'aerial' } : {}) };
  await handler({ method, url, headers, body }, r);
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, headers: r.headers };
}
const cookieOf = setCookie => [].concat(setCookie || []).map(c => c.split(';')[0]).join('; ');

// A fresh world per test: fake Supabase + Stripe/PayPal/Discord mocks that record what they were asked.
function world(opts) {
  const fake = new FakeSupabase(opts).install();
  const w = { fake, stripe: [], paypal: [], discord: [], stripeFails: false };
  fake.other = async (url, init = {}) => {
    if (url.startsWith('https://discord.test')) { w.discord.push(JSON.parse(init.body).content); return res(204, null); }
    if (url.includes('stripe.com')) {
      w.stripe.push({ url, init });
      if (url.endsWith('/v1/checkout/sessions')) return res(200, { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
      if (w.stripeFails) return res(402, { error: { message: 'Your card was declined.' } });
      if (url.endsWith('/capture')) return res(200, { id: 'pi_test_1', status: 'succeeded' });
      if (url.endsWith('/cancel')) return res(200, { id: 'pi_test_1', status: 'canceled' });
    }
    if (url.includes('paypal.com')) {
      w.paypal.push({ url, init });
      if (url.endsWith('/v1/oauth2/token')) return res(200, { access_token: 'tok' });
      if (url.endsWith('/v2/checkout/orders')) return res(200, { id: 'PPORDER12345', links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDER12345' }] });
      if (url.endsWith('/authorize')) return res(200, { status: 'COMPLETED', purchase_units: [{ description: 'Boost', custom_id: 'x', payments: { authorizations: [{ id: 'AUTH12345678', amount: { value: '14.40' } }] } }] });
      if (url.endsWith('/capture')) return res(201, { status: 'COMPLETED' });
      if (url.endsWith('/void')) return res(204, null);
    }
    return res(404, { error: 'unmocked ' + url });
  };
  w.as = (id) => fake.token(id).cookie;
  w.admin = fake.addUser({ email: 'boss@example.com', role: 'admin', name: 'Boss' });
  w.booster = fake.addUser({ email: 'ace@example.com', role: 'booster', name: 'Ace' });
  w.customer = fake.addUser({ email: 'player@example.com', role: 'customer', name: 'Player' });
  return w;
}
const adminPost = (w, body, who = w.admin) => call(admin, { method: 'POST', body, cookie: w.as(who) });

// ---------------- sign up, sign in, sessions ----------------
test('sign up: validates input, needs consent, and asks for email confirmation', async () => {
  const w = world();
  const ok = { action: 'signup', email: 'New@Example.com', password: 'a-long-password', display_name: 'Newbie', consent: true };
  for (const bad of [{ ...ok, email: 'nope' }, { ...ok, password: 'short' }, { ...ok, display_name: '<script>' }, { ...ok, consent: false }, { ...ok, password: 'x'.repeat(80) }]) {
    assert.equal((await call(auth, { method: 'POST', body: bad })).status, 400, JSON.stringify(bad));
  }
  const r = await call(auth, { method: 'POST', body: ok });
  assert.equal(r.status, 200);
  assert.equal(r.json.confirm, true);
  assert.equal(r.headers['set-cookie'], undefined);                              // not signed in until the email is confirmed
  const p = w.fake.tables.profiles.find(x => x.email === 'new@example.com');     // email is lower-cased
  assert.ok(p); assert.equal(p.role, 'customer'); assert.equal(p.display_name, 'Newbie');
  assert.match(w.fake.mail[0].redirect, /^https:\/\/aerial\.test\/accedi/);
});

test('sign up with email confirmation off signs the user in straight away', async () => {
  const w = world({ confirmEmails: false });
  const r = await call(auth, { method: 'POST', body: { action: 'signup', email: 'quick@example.com', password: 'a-long-password', consent: true } });
  assert.equal(r.status, 200); assert.equal(r.json.signedIn, true);
  assert.match(cookieOf(r.headers['set-cookie']), /aerial_at=/);
});

test('every state-changing request needs the aerial header (CSRF) and a same-site origin', async () => {
  world();
  const body = { action: 'login', email: 'player@example.com', password: 'correct horse 1' };
  assert.equal((await call(auth, { method: 'POST', body, csrf: false })).status, 403);
  const r = mockRes();
  await auth({ method: 'POST', body, headers: { host: 'aerial.test', 'x-requested-with': 'aerial', origin: 'https://evil.example' } }, r);
  assert.equal(r.statusCode, 403);
  assert.equal((await call(auth, { method: 'POST', body })).status, 200);
});

test('login sets HttpOnly SameSite cookies (Secure off localhost) and never returns a token', async () => {
  world();
  const body = { action: 'login', email: 'player@example.com', password: 'correct horse 1' };
  const r = await call(auth, { method: 'POST', body });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ['ok', 'user']);
  assert.equal(r.json.user.role, 'customer');
  const cookies = [].concat(r.headers['set-cookie']);
  assert.equal(cookies.length, 2);
  for (const c of cookies) assert.match(c, /HttpOnly; SameSite=Lax/), assert.match(c, /Secure/), assert.match(c, /Path=\//);
  const local = await call(auth, { method: 'POST', body, host: 'localhost:3000' });
  assert.doesNotMatch([].concat(local.headers['set-cookie'])[0], /Secure/);
});

test('login: wrong password and unknown email look the same; unconfirmed and suspended are told apart', async () => {
  const w = world();
  w.fake.addUser({ email: 'pending@example.com', confirmed: false });
  w.fake.addUser({ email: 'banned@example.com', banned: true });
  const login = (email, password = 'correct horse 1') => call(auth, { method: 'POST', body: { action: 'login', email, password } });
  const wrong = await login('player@example.com', 'nope nope nope'), unknown = await login('ghost@example.com');
  assert.equal(wrong.status, 401); assert.deepEqual(wrong.json, unknown.json);
  assert.equal((await login('pending@example.com')).status, 403);
  const banned = await login('banned@example.com');
  assert.equal(banned.status, 403); assert.match(banned.json.error, /sospeso/);
  assert.equal(banned.headers['set-cookie'], undefined);
});

test('GET /api/auth reports who is signed in; an expired access token is refreshed from the refresh cookie', async () => {
  const w = world();
  assert.equal((await call(auth)).json.user, null);
  const s = w.fake.token(w.customer);
  const me = await call(auth, { cookie: s.cookie });
  assert.equal(me.json.user.email, 'player@example.com');
  w.fake.access.delete(s.at);                                                   // the access token has expired
  const again = await call(auth, { cookie: s.cookie });
  assert.equal(again.json.user.email, 'player@example.com');
  assert.match(cookieOf(again.headers['set-cookie']), /aerial_at=at_/);         // new cookies were issued
  const junk = await call(auth, { cookie: 'aerial_at=bad; aerial_rt=bad' });
  assert.equal(junk.json.user, null);
  assert.match([].concat(junk.headers['set-cookie']).join(' '), /Max-Age=0/);   // and bad ones are cleared
});

test('logout revokes the session and clears the cookies', async () => {
  const w = world();
  const s = w.fake.token(w.customer);
  const r = await call(auth, { method: 'POST', body: { action: 'logout' }, cookie: s.cookie });
  assert.equal(r.status, 200);
  assert.match([].concat(r.headers['set-cookie']).join(' '), /Max-Age=0/);
  assert.equal(w.fake.access.has(s.at), false);
});

test('password recovery answers the same for known and unknown addresses', async () => {
  const w = world();
  const a = await call(auth, { method: 'POST', body: { action: 'recover', email: 'player@example.com' } });
  const b = await call(auth, { method: 'POST', body: { action: 'recover', email: 'ghost@example.com' } });
  assert.equal(a.status, 200); assert.deepEqual(a.json, b.json);
  assert.match(w.fake.mail[0].redirect, /\/accedi\?reset=1$/);
});

test('links from emails: tokens become a cookie session, bad tokens do not, and a reset changes the password', async () => {
  const w = world();
  const s = w.fake.token(w.customer);
  const ok = await call(auth, { method: 'POST', body: { action: 'session', access_token: s.at, refresh_token: s.rt, expires_in: 3600 } });
  assert.equal(ok.status, 200); assert.equal(ok.json.user.email, 'player@example.com');
  const bad = await call(auth, { method: 'POST', body: { action: 'session', access_token: 'forged', refresh_token: 'forged' } });
  assert.equal(bad.status, 401);
  const reset = await call(auth, { method: 'POST', body: { action: 'reset', access_token: s.at, refresh_token: s.rt, password: 'brand new pass 9' } });
  assert.equal(reset.status, 200);
  assert.equal(w.fake.users.get(w.customer).password, 'brand new pass 9');
  assert.equal((await call(auth, { method: 'POST', body: { action: 'reset', access_token: s.at, password: 'short' } })).status, 400);
});

// ---------------- roles ----------------
test('admin endpoints: 401 signed out, 403 for customers and boosters, 200 for admins', async () => {
  const w = world();
  assert.equal((await call(admin, { url: '/api/admin?view=orders' })).status, 401);
  assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.customer) })).status, 403);
  assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.booster) })).status, 403);
  assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.admin) })).status, 200);
  assert.equal((await call(admin, { method: 'POST', body: { action: 'set_role', user_id: w.customer, role: 'admin' }, cookie: w.as(w.customer) })).status, 403);
  assert.equal(w.fake.profile(w.customer).role, 'customer');
});

test('a role in the request body or cookie is never believed: the database decides', async () => {
  const w = world();
  const r = await call(admin, { url: '/api/admin?view=users&role=admin', cookie: w.as(w.customer) + '; role=admin' });
  assert.equal(r.status, 403);
});

test('a suspended account loses access immediately, even with a live session', async () => {
  const w = world();
  const cookie = w.as(w.customer);
  assert.equal((await call(account, { cookie })).status, 200);
  w.fake.profile(w.customer).banned = true;
  assert.equal((await call(account, { cookie })).status, 403);
  assert.equal((await call(checkout, { method: 'POST', body: {}, cookie })).status, 403);
});

test('admins manage roles and suspensions; never their own; nothing outside the known roles', async () => {
  const w = world();
  assert.equal((await adminPost(w, { action: 'set_role', user_id: w.customer, role: 'booster' })).status, 200);
  assert.equal(w.fake.profile(w.customer).role, 'booster');
  for (const body of [{ action: 'set_role', user_id: w.customer, role: 'owner' }, { action: 'set_role', user_id: 'not-a-uuid', role: 'admin' },
    { action: 'set_role', user_id: w.admin, role: 'customer' }, { action: 'set_banned', user_id: w.admin, banned: true }]) {
    assert.equal((await adminPost(w, body)).status, 400, JSON.stringify(body));
  }
  assert.equal(w.fake.profile(w.admin).role, 'admin');
  assert.equal((await adminPost(w, { action: 'set_banned', user_id: w.customer, banned: true })).status, 200);
  assert.equal(w.fake.profile(w.customer).banned, true);
  assert.equal((await adminPost(w, { action: 'set_banned', user_id: w.customer, banned: false })).status, 200);
  assert.equal((await adminPost(w, { action: 'nuke' })).status, 400);
});

test('the booster list holds active boosters and admins, never customers or suspended people', async () => {
  const w = world();
  w.fake.addUser({ email: 'gone@example.com', role: 'booster', banned: true });
  const r = await call(admin, { url: '/api/admin?view=boosters', cookie: w.as(w.admin) });
  assert.deepEqual(r.json.boosters.map(b => [b.display_name, b.role]), [['Ace', 'booster'], ['Boss', 'admin']]);
});

// ---------------- checkout with an account ----------------
const order = { kind: 'boost', from: 10, to: 14, playlist: '2v2', extras: [] };
const checkoutBody = (extra = {}) => ({ order, email: 'someone-else@example.com', epic: 'Player One', method: 'stripe', consent: true, ...extra });

test('checkout needs a signed-in user and the CSRF header', async () => {
  const w = world();
  assert.equal((await call(checkout, { method: 'POST', body: checkoutBody() })).status, 401);
  assert.equal((await call(checkout, { method: 'POST', body: checkoutBody(), cookie: w.as(w.customer), csrf: false })).status, 403);
  assert.equal(w.fake.tables.orders.length, 0);
});

test('checkout saves a pending order on the account, ties it to the Stripe session and uses the account email', async () => {
  const w = world();
  const r = await call(checkout, { method: 'POST', body: checkoutBody({ order: { ...order, price: 1 } }), cookie: w.as(w.customer) });
  assert.equal(r.status, 200);
  assert.equal(r.json.url, 'https://checkout.stripe.com/c/pay/cs_test_1');
  const [row] = w.fake.tables.orders;
  assert.equal(row.user_id, w.customer); assert.equal(row.status, 'pending'); assert.equal(row.amount_cents, 1440);   // the server's price
  assert.equal(row.stripe_session_id, 'cs_test_1'); assert.equal(row.kind, 'boost');
  const form = new URLSearchParams(w.stripe[0].init.body.toString());
  assert.equal(form.get('customer_email'), 'player@example.com');            // not the one typed in the form
  assert.equal(form.get('client_reference_id'), row.id);
  assert.equal(form.get('metadata[order_id]'), row.id);
  assert.equal(form.get('payment_intent_data[capture_method]'), 'manual');
  assert.equal(w.fake.profile(w.customer).epic_name, 'Player One');          // remembered for next time
  assert.deepEqual(w.fake.events(row.id), ['created']);
});

test('checkout → PayPal keeps the order id in custom_id, and a failing provider cancels the pending order', async () => {
  const w = world();
  const r = await call(checkout, { method: 'POST', body: checkoutBody({ method: 'paypal' }), cookie: w.as(w.customer) });
  assert.equal(r.status, 200);
  const [row] = w.fake.tables.orders;
  assert.equal(row.paypal_order_id, 'PPORDER12345');
  assert.equal(JSON.parse(w.paypal[1].init.body).purchase_units[0].custom_id, row.id);

  const w2 = world();
  w2.fake.other = async () => res(500, { error: 'down' });
  const bad = await call(checkout, { method: 'POST', body: checkoutBody(), cookie: w2.as(w2.customer) });
  assert.equal(bad.status, 503);
  assert.equal(w2.fake.tables.orders[0].status, 'canceled');
});

test('checkout still rejects tampered orders before touching the database', async () => {
  const w = world();
  const r = await call(checkout, { method: 'POST', body: checkoutBody({ order: { ...order, from: 14, to: 10 } }), cookie: w.as(w.customer) });
  assert.equal(r.status, 400);
  assert.equal(w.fake.tables.orders.length, 0);
});

// ---------------- Stripe webhook ----------------
function webhookReq(event, secret = 'whsec_t') {
  const raw = JSON.stringify(event), t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return Object.assign(Readable.from([Buffer.from(raw)]), { method: 'POST', headers: { host: 'aerial.test', 'stripe-signature': `t=${t},v1=${sig}` } });
}
const completed = (orderId, extra = {}) => ({ type: 'checkout.session.completed', data: { object: {
  id: 'cs_test_1', payment_intent: 'pi_test_1', amount_total: 1440, customer_email: 'player@example.com',
  metadata: { order_id: orderId, order: 'Boost', epic: 'Player One' }, ...extra } } });

test('webhook: a paid session moves the order to authorized, once, and announces it once', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_payment_intent: null });
  for (let i = 0; i < 2; i++) {   // Stripe retries deliveries
    const r = mockRes();
    await webhook(webhookReq(completed(row.id)), r);
    assert.equal(r.statusCode, 200);
  }
  assert.equal(row.status, 'authorized'); assert.equal(row.stripe_payment_intent, 'pi_test_1'); assert.ok(row.authorized_at);
  assert.equal(w.discord.length, 1);
  assert.match(w.discord[0], new RegExp(`#${row.number}`));
  assert.deepEqual(w.fake.events(row.id), ['authorized']);
});

test('webhook: bad signature is refused and changes nothing; an unknown order id is harmless', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'pending' });
  const r = mockRes();
  await webhook(webhookReq(completed(row.id), 'whsec_wrong'), r);
  assert.equal(r.statusCode, 400); assert.equal(row.status, 'pending');
  const r2 = mockRes();
  await webhook(webhookReq(completed(crypto.randomUUID())), r2);
  assert.equal(r2.statusCode, 200);
});

test('PayPal return: authorizes the hold and moves the order to authorized', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, method: 'paypal', status: 'pending', paypal_order_id: 'PPORDER12345', stripe_payment_intent: null });
  const r = mockRes();
  await paypalReturn({ method: 'GET', url: '/api/paypal-return?token=PPORDER12345', headers: { host: 'aerial.test' } }, r);
  assert.equal(r.statusCode, 303); assert.match(r.headers.location, /\/grazie\?pagamento=paypal$/);
  assert.equal(row.status, 'authorized'); assert.equal(row.paypal_authorization_id, 'AUTH12345678');
});

// ---------------- admin: assign, capture, cancel, complete ----------------
test('assign: only active boosters, only orders that are paid and not yet charged', async () => {
  const w = world();
  const paid = w.fake.addOrder({ user_id: w.customer, status: 'authorized' });
  const unpaid = w.fake.addOrder({ user_id: w.customer, status: 'pending' });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: w.customer })).status, 400);   // a customer is not a booster
  assert.equal((await adminPost(w, { action: 'assign', order_id: unpaid.id, booster_id: w.booster })).status, 409);
  assert.equal((await adminPost(w, { action: 'assign', order_id: 'x', booster_id: w.booster })).status, 400);
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: w.booster })).status, 200);
  assert.equal(paid.status, 'assigned'); assert.equal(paid.booster_id, w.booster);
  const other = w.fake.addUser({ email: 'ace2@example.com', role: 'booster', name: 'Ace Two' });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: other })).status, 200);   // the admin can change their mind
  assert.equal(paid.booster_id, other);
  w.fake.profile(other).banned = true;
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: other })).status, 400);
});

test('assign: an admin can take the order themselves and then sees it under their own account', async () => {
  const w = world();
  const paid = w.fake.addOrder({ user_id: w.customer, status: 'authorized', epic: 'FlyingPlayer' });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: w.admin })).status, 200);
  assert.equal(paid.status, 'assigned'); assert.equal(paid.booster_id, w.admin);
  const r = await call(account, { cookie: w.as(w.admin) });
  assert.deepEqual(r.json.assigned.map(o => o.id), [paid.id]);
  w.fake.profile(w.admin).banned = true;                                           // a suspended admin is not a valid pick anyway
  assert.equal((await call(admin, { url: '/api/admin?view=boosters', cookie: w.as(w.admin) })).status, 403);
  w.fake.profile(w.admin).banned = false;
  const other = w.fake.addUser({ email: 'boss2@example.com', role: 'admin', name: 'Boss Two', banned: true });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: other })).status, 400);
});

test('capture: no booster, no charge; one charge per order, with an idempotency key', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'authorized' });
  assert.equal((await adminPost(w, { action: 'capture', order_id: row.id })).status, 409);
  assert.equal(w.stripe.length, 0);
  await adminPost(w, { action: 'assign', order_id: row.id, booster_id: w.booster });
  const r = await adminPost(w, { action: 'capture', order_id: row.id });
  assert.equal(r.status, 200);
  assert.equal(row.status, 'active'); assert.ok(row.captured_at);
  assert.equal(w.stripe.length, 1);
  assert.equal(w.stripe[0].url, 'https://api.stripe.com/v1/payment_intents/pi_test_1/capture');
  assert.equal(w.stripe[0].init.headers['Idempotency-Key'], `aerial-capture-${row.id}`);
  const again = await adminPost(w, { action: 'capture', order_id: row.id });
  assert.equal(again.status, 409); assert.match(again.json.error, /già/);
  assert.equal(w.stripe.length, 1);                                             // the customer was not charged twice
  assert.deepEqual(w.fake.events(row.id), ['assigned', 'captured']);
});

test('capture: two admins at once charge once', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  const [a, b] = await Promise.all([adminPost(w, { action: 'capture', order_id: row.id }), adminPost(w, { action: 'capture', order_id: row.id })]);
  assert.equal(w.stripe.filter(c => c.url.endsWith('/capture')).length, 1);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
});

test('capture: a charge left half-done is not retried while fresh, and is taken over (safely) once stale', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'capturing', booster_id: w.booster });
  const fresh = await adminPost(w, { action: 'capture', order_id: row.id });
  assert.equal(fresh.status, 409); assert.match(fresh.json.error, /in corso/);
  assert.equal(w.stripe.length, 0);
  row.updated_at = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  assert.equal((await adminPost(w, { action: 'capture', order_id: row.id })).status, 200);
  assert.equal(row.status, 'active');
  assert.equal(w.stripe[0].init.headers['Idempotency-Key'], `aerial-capture-${row.id}`);   // same key as the first attempt
});

test('capture: a declined charge puts the order back to "assigned", says why, and can be retried', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  w.stripeFails = true;
  const r = await adminPost(w, { action: 'capture', order_id: row.id });
  assert.equal(r.status, 502); assert.match(r.json.error, /declined/);
  assert.equal(row.status, 'assigned'); assert.equal(row.captured_at, null);
  assert.ok(w.fake.events(row.id).includes('capture_failed'));
  w.stripeFails = false;
  assert.equal((await adminPost(w, { action: 'capture', order_id: row.id })).status, 200);
  assert.equal(row.status, 'active');
});

test('capture via PayPal uses the stored authorization', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, method: 'paypal', status: 'assigned', booster_id: w.booster, paypal_authorization_id: 'AUTH12345678', stripe_payment_intent: null });
  assert.equal((await adminPost(w, { action: 'capture', order_id: row.id })).status, 200);
  assert.match(w.paypal.at(-1).url, /\/v2\/payments\/authorizations\/AUTH12345678\/capture$/);
  assert.equal(row.status, 'active');
});

test('cancel releases the hold (Stripe or PayPal) and cannot undo a charge', async () => {
  const w = world();
  const a = w.fake.addOrder({ user_id: w.customer, status: 'authorized' });
  assert.equal((await adminPost(w, { action: 'cancel', order_id: a.id })).status, 200);
  assert.equal(a.status, 'canceled'); assert.ok(a.canceled_at);
  assert.equal(w.stripe[0].url, 'https://api.stripe.com/v1/payment_intents/pi_test_1/cancel');

  const p = w.fake.addOrder({ user_id: w.customer, method: 'paypal', status: 'assigned', booster_id: w.booster, paypal_authorization_id: 'AUTH12345678', stripe_payment_intent: null });
  assert.equal((await adminPost(w, { action: 'cancel', order_id: p.id })).status, 200);
  assert.match(w.paypal.at(-1).url, /authorizations\/AUTH12345678\/void$/);

  const unpaid = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_payment_intent: null });
  const before = w.stripe.length;
  assert.equal((await adminPost(w, { action: 'cancel', order_id: unpaid.id })).status, 200);
  assert.equal(w.stripe.length, before);                                        // nothing to release

  const charged = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  const r = await adminPost(w, { action: 'cancel', order_id: charged.id });
  assert.equal(r.status, 409); assert.match(r.json.error, /rimborsalo/);
  assert.equal(charged.status, 'active');
});

test('cancel: if the hold cannot be released the order stays as it was', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'authorized' });
  w.stripeFails = true;
  const r = await adminPost(w, { action: 'cancel', order_id: row.id });
  assert.equal(r.status, 502); assert.equal(row.status, 'authorized');
});

test('complete only after the money has been taken', async () => {
  const w = world();
  const a = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  assert.equal((await adminPost(w, { action: 'complete', order_id: a.id })).status, 409);
  a.status = 'active';
  assert.equal((await adminPost(w, { action: 'complete', order_id: a.id })).status, 200);
  assert.equal(a.status, 'completed'); assert.ok(a.completed_at);
});

test('admin lists orders with customer and booster, filters by status and search, and shows the history', async () => {
  const w = world();
  const a = w.fake.addOrder({ user_id: w.customer, status: 'authorized', title: 'Boost Platino → Diamante', epic: 'FlyingPlayer' });
  w.fake.addOrder({ user_id: w.customer, status: 'completed', booster_id: w.booster, title: 'Coaching 5 sessioni' });
  const cookie = w.as(w.admin);
  const all = await call(admin, { url: '/api/admin?view=orders', cookie });
  assert.equal(all.json.orders.length, 2);
  assert.deepEqual(all.json.counts, { pending: 0, authorized: 1, assigned: 0, capturing: 0, active: 0, completed: 1, canceled: 0 });
  const open = await call(admin, { url: '/api/admin?view=orders&status=authorized', cookie });
  assert.deepEqual(open.json.orders.map(o => o.id), [a.id]);
  assert.equal(open.json.orders[0].customer.email, 'player@example.com');
  assert.equal(open.json.orders[0].stripe_payment_intent, undefined);           // payment ids never leave the server
  const found = await call(admin, { url: '/api/admin?view=orders&q=flyingplayer', cookie });
  assert.equal(found.json.orders.length, 1);
  await adminPost(w, { action: 'assign', order_id: a.id, booster_id: w.booster });
  const hist = await call(admin, { url: `/api/admin?view=history&order_id=${a.id}`, cookie });
  assert.equal(hist.json.events[0].type, 'assigned'); assert.equal(hist.json.events[0].actor, 'Boss');
});

// ---------------- what customers and boosters see ----------------
test('a customer sees only their own orders, without payment details', async () => {
  const w = world();
  const mine = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  const other = w.fake.addUser({ email: 'other@example.com' });
  w.fake.addOrder({ user_id: other, status: 'authorized' });
  const r = await call(account, { cookie: w.as(w.customer) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.orders.map(o => o.id), [mine.id]);
  assert.equal(r.json.orders[0].booster.display_name, 'Ace');
  assert.equal(r.json.assigned, undefined);                                     // not a booster
  assert.doesNotMatch(JSON.stringify(r.json), /pi_test|stripe|paypal|player@example\.com.*other@example/);
});

test('a booster sees the work assigned to them — the player name, not the customer email or the price', async () => {
  const w = world();
  const mine = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster, epic: 'FlyingPlayer' });
  w.fake.addOrder({ user_id: w.customer, status: 'authorized' });                // not assigned to them
  const r = await call(account, { cookie: w.as(w.booster) });
  assert.deepEqual(r.json.assigned.map(o => o.id), [mine.id]);
  assert.equal(r.json.assigned[0].epic, 'FlyingPlayer');
  const text = JSON.stringify(r.json.assigned);
  assert.doesNotMatch(text, /player@example\.com|amount|pi_test/);
});

test('profile edits are validated and can only touch name and Epic name', async () => {
  const w = world();
  const patch = body => call(account, { method: 'PATCH', body, cookie: w.as(w.customer) });
  assert.equal((await patch({ display_name: 'X' })).status, 400);
  assert.equal((await patch({ epic_name: '<b>' })).status, 400);
  assert.equal((await patch({ role: 'admin', banned: false })).status, 400);    // unknown fields are ignored → nothing to update
  assert.equal(w.fake.profile(w.customer).role, 'customer');
  const ok = await patch({ display_name: 'Nuovo Nome', epic_name: 'Cool Name' });
  assert.equal(ok.status, 200); assert.equal(w.fake.profile(w.customer).epic_name, 'Cool Name');
  assert.equal((await call(account, { method: 'PATCH', body: { display_name: 'Zed' }, cookie: w.as(w.customer), csrf: false })).status, 403);
});

test('without Supabase configured the site keeps working: account endpoints say so, checkout stays a guest checkout', async () => {
  for (const k of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[k];
  const me = await call(auth);
  assert.deepEqual(me.json, { enabled: false, user: null });
  assert.equal((await call(admin, { url: '/api/admin?view=orders' })).status, 503);
  global.fetch = async () => res(200, { id: 'cs_g', url: 'https://checkout.stripe.com/c/pay/cs_g' });
  const r = await call(checkout, { method: 'POST', body: checkoutBody({ email: 'guest@example.com' }), csrf: false });
  assert.equal(r.status, 200); assert.equal(r.json.url, 'https://checkout.stripe.com/c/pay/cs_g');
});
