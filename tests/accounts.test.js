// Accounts, roles, checkout-with-account, the webhook and the admin order flow, against a fake Supabase.
// Run: node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { FakeSupabase, res } = require('./fake-supabase.js');
const { stripeSays } = require('./stripe-says.js');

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
  const w = { fake, stripe: [], paypal: [], discord: [], stripeFails: false, stripeSilent: false, sessionPaid: false, refundsMade: [], capture: { status: 'COMPLETED', value: '14.40', currency_code: 'EUR' } };
  fake.other = async (url, init = {}) => {
    if (url.startsWith('https://discord.test')) { w.discord.push(JSON.parse(init.body).content); return res(204, null); }
    if (url.includes('stripe.com')) {
      w.stripe.push({ url, init });
      const no = stripeSays(url, init);
      if (no) return res(400, { error: { message: no } });
      if (url.endsWith('/v1/checkout/sessions')) return res(200, { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
      if (w.stripeFails) return res(402, { error: { message: 'Your card was declined.' } });
      if (url.includes('/v1/refunds?')) return res(200, { data: w.refundsMade });
      if (url.endsWith('/v1/refunds')) {
        const f = new URLSearchParams(String(init.body)), made = { id: 're_1', status: 'succeeded', amount: Number(f.get('amount')), metadata: { key: f.get('metadata[key]') } };
        w.refundsMade.push(made);
        if (w.stripeSilent) throw new Error('timeout');                    // Stripe did it, and we never heard back
        return res(200, made);
      }
      if (url.endsWith('/expire')) return w.sessionPaid ? res(400, { error: { message: 'not open' } }) : res(200, { status: 'expired' });
      if (url.includes('/v1/checkout/sessions/')) return res(200, { status: 'complete' });
    }
    if (url.includes('paypal.com')) {
      w.paypal.push({ url, init });
      if (url.endsWith('/v1/oauth2/token')) return res(200, { access_token: 'tok' });
      if (url.endsWith('/v2/checkout/orders')) return res(200, { id: 'PPORDER12345', links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PPORDER12345' }] });
      const cap = { id: 'CAP123456789', status: w.capture.status, amount: { value: w.capture.value, currency_code: w.capture.currency_code } };
      if (w.capture.silent) throw new Error('timeout');
      if (w.capture.refused) return res(422, { message: 'declined', details: [{ issue: 'INSTRUMENT_DECLINED' }] });
      if (url.endsWith('/capture')) return res(201, { status: 'COMPLETED', purchase_units: [{ description: 'Boost', custom_id: 'x', payments: { captures: [cap] } }] });
      if (url.endsWith('/CAP123456789')) return res(200, cap);
      if (url.endsWith('/refund')) return res(201, { id: 'RF1', status: 'COMPLETED' });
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
const checkoutBody = (extra = {}) => ({ order, email: 'someone-else@example.com', epic: 'Player One', method: 'stripe', consent: true, from: { how: 'other' }, ...extra });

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
  assert.equal(form.get('payment_intent_data[capture_method]'), null);         // charged at once
  assert.equal(row.refunded_cents, 0);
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
  assert.match(bad.json.error, /altro metodo/);
});

test('when Stripe says no, the admin finds its reason in the order history, and the customer only a plain message', async () => {
  const w = world(), keys = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'].map(k => [k, process.env[k]]);
  keys.forEach(([k]) => delete process.env[k]);
  try {
    w.fake.other = async () => res(403, { error: { message: 'Your account cannot currently make live charges.' } });
    const r = await call(checkout, { method: 'POST', body: checkoutBody(), cookie: w.as(w.customer) });
    assert.equal(r.status, 503);
    assert.equal(r.json.error, 'Il pagamento non è disponibile in questo momento. Riprova tra poco.');   // no other method to suggest, and not Stripe's words
    const [o] = w.fake.tables.orders;
    assert.equal(o.status, 'canceled');
    const { events } = (await call(admin, { url: `/api/admin?view=history&order_id=${o.id}`, cookie: w.as(w.admin) })).json;
    assert.equal(events.find(e => e.type === 'checkout_failed').data.error, 'Stripe: Your account cannot currently make live charges.');
  } finally { keys.forEach(([k, v]) => { process.env[k] = v; }); }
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
  id: 'cs_test_1', payment_intent: 'pi_test_1', payment_status: 'paid', amount_total: 1440, currency: 'eur', customer_email: 'player@example.com',
  metadata: { order_id: orderId, order: 'Boost', epic: 'Player One' }, ...extra } } });

test('webhook: a paid session moves the order to paid, once, and announces it once', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_payment_intent: null });
  for (let i = 0; i < 2; i++) {   // Stripe retries deliveries
    const r = mockRes();
    await webhook(webhookReq(completed(row.id)), r);
    assert.equal(r.statusCode, 200);
  }
  assert.equal(row.status, 'paid'); assert.equal(row.stripe_payment_intent, 'pi_test_1'); assert.ok(row.paid_at);
  assert.equal(w.discord.length, 1);
  assert.match(w.discord[0], new RegExp(`#${row.number}`));
  assert.deepEqual(w.fake.events(row.id), ['paid']);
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

// ---------------- PayPal: the buyer comes back, the server takes the payment ----------------
const backFromPayPal = async (query = 'token=PPORDER12345') => { const r = mockRes(); await paypalReturn({ method: 'GET', url: `/api/paypal-return?${query}`, headers: { host: 'aerial.test' } }, r); assert.equal(r.statusCode, 303); return r.headers.location.replace('https://aerial.test', ''); };
const paypalOrder = (w, extra) => w.fake.addOrder({ user_id: w.customer, method: 'paypal', status: 'pending', paypal_order_id: 'PPORDER12345', stripe_payment_intent: null, ...extra });
const captures = w => w.paypal.filter(c => c.url.endsWith('/capture'));

test('PayPal return: takes the payment, marks the order paid, and opening the page again does nothing more', async () => {
  const w = world(), row = paypalOrder(w);
  assert.equal(await backFromPayPal(), '/grazie?pagamento=paypal');
  assert.equal(row.status, 'paid'); assert.equal(row.paypal_capture_id, 'CAP123456789'); assert.ok(row.paid_at);
  assert.equal(captures(w)[0].init.headers['PayPal-Request-Id'], 'aerial-capture-PPORDER12345');
  assert.match(w.discord[0], new RegExp(`Nuovo ordine #${row.number} pagato con PayPal.*14\\.40 €`));
  assert.equal(await backFromPayPal('token=PPORDER12345&lang=en'), '/en/grazie?pagamento=paypal');
  assert.equal(captures(w).length, 1); assert.equal(w.discord.length, 1);
  assert.deepEqual(w.fake.events(row.id), ['paid']);
});

test('PayPal return: a payment PayPal is still checking leaves the order pending, and is recorded once it is through', async () => {
  const w = world(), row = paypalOrder(w, { created_at: new Date(Date.now() - 864e5).toISOString() });
  w.capture.status = 'PENDING';
  assert.equal(await backFromPayPal(), '/grazie?pagamento=paypal&attesa=1');
  assert.equal(await backFromPayPal(), '/grazie?pagamento=paypal&attesa=1');
  assert.equal(row.status, 'pending'); assert.equal(row.paypal_capture_id, 'CAP123456789');
  assert.equal(captures(w).length, 1);                                                        // asked for once, then only looked at
  assert.equal(w.discord.length, 1); assert.match(w.discord[0], /non assegnarlo.*api\/paypal-return\?token=PPORDER12345/);
  assert.equal((await call(account, { cookie: w.as(w.customer) })).json.orders.length, 1);    // still on the customer's page after an hour
  assert.equal((await adminPost(w, { action: 'cancel', order_id: row.id })).status, 409);     // the money may arrive any moment
  w.capture.status = 'COMPLETED';
  assert.equal(await backFromPayPal(), '/grazie?pagamento=paypal');
  assert.equal(row.status, 'paid');
});

test('PayPal return: nothing is charged for a canceled or unknown order, and a refusal is not a thank-you', async () => {
  const w = world(), row = paypalOrder(w, { status: 'canceled' });
  assert.equal(await backFromPayPal(), '/annullato?errore=1');
  assert.equal(await backFromPayPal('token=UNKNOWN12345'), '/annullato?errore=1');
  assert.equal(w.paypal.length, 0);
  row.status = 'pending'; w.capture.refused = true;
  assert.equal(await backFromPayPal(), '/annullato?errore=1');
  assert.equal(row.status, 'pending'); assert.equal(w.discord.length, 0);
});

test('PayPal return: a wrong amount or no answer never says "paid" nor "nothing was charged"', async () => {
  for (const capture of [{ value: '1.40' }, { currency_code: 'USD' }, { silent: true }]) {
    const w = world(), row = paypalOrder(w);
    Object.assign(w.capture, capture);
    assert.equal(await backFromPayPal(), '/grazie?pagamento=paypal&attesa=1', JSON.stringify(capture));
    assert.equal(row.status, 'pending'); assert.equal(w.discord.length, 1); assert.match(w.discord[0], /⚠️/);
  }
});

test('on a database without the refund columns checkout stops before the payment page, and the lists still work', async () => {
  const w = world(); w.fake.addOrder({ user_id: w.customer, status: 'completed' });
  w.fake.oldOrders = true;
  const r = await call(checkout, { method: 'POST', body: checkoutBody(), cookie: w.as(w.customer) });
  assert.equal(r.status, 503); assert.equal(w.stripe.length, 0); assert.equal(w.fake.tables.orders.length, 1);
  assert.equal((await call(account, { cookie: w.as(w.customer) })).status, 200);
  assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.admin) })).status, 200);
});

// ---------------- the work: assign, start, deliver, confirm, reopen ----------------
const accountPost = (w, who, body) => call(account, { method: 'POST', body, cookie: w.as(who) });
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString();

test('assign: only active boosters, only orders that are paid and still open', async () => {
  const w = world();
  const paid = w.fake.addOrder({ user_id: w.customer });
  const unpaid = w.fake.addOrder({ user_id: w.customer, status: 'pending' });
  const closed = w.fake.addOrder({ user_id: w.customer, status: 'completed' });
  const give = (o, who) => adminPost(w, { action: 'assign', order_id: o.id, booster_id: who });
  assert.equal((await give(paid, w.customer)).status, 400);                      // a customer is not a booster
  assert.equal((await give(unpaid, w.booster)).status, 409);
  assert.equal((await give(closed, w.booster)).status, 409);
  assert.equal((await adminPost(w, { action: 'assign', order_id: 'x', booster_id: w.booster })).status, 400);
  assert.equal((await give(paid, w.booster)).status, 200);
  assert.equal(paid.status, 'assigned'); assert.equal(paid.booster_id, w.booster);
  const other = w.fake.addUser({ email: 'ace2@example.com', role: 'booster', name: 'Ace Two' });
  assert.equal((await give(paid, other)).status, 200);                          // the admin can change their mind
  assert.equal(paid.booster_id, other);
  w.fake.profile(other).banned = true;
  assert.equal((await give(paid, other)).status, 400);
});

test('assign: a new booster starts from the beginning, except on work already delivered; the same booster changes nothing', async () => {
  const w = world();
  const other = w.fake.addUser({ email: 'zen@example.com', role: 'booster', name: 'Zen' });
  for (const [from, to] of [['assigned', 'assigned'], ['active', 'assigned'], ['delivered', 'delivered']]) {
    const o = w.fake.addOrder({ user_id: w.customer, status: from, booster_id: w.booster });
    assert.equal((await adminPost(w, { action: 'assign', order_id: o.id, booster_id: w.booster })).status, 200);
    assert.equal(o.status, from); assert.deepEqual(w.fake.events(o.id), []);
    assert.equal((await adminPost(w, { action: 'assign', order_id: o.id, booster_id: other })).status, 200);
    assert.equal(o.status, to, from); assert.equal(o.booster_id, other);
  }
});

test('assign: an admin can take the order themselves and then sees it under their own account', async () => {
  const w = world();
  const paid = w.fake.addOrder({ user_id: w.customer, epic: 'FlyingPlayer' });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: w.admin })).status, 200);
  assert.equal(paid.status, 'assigned'); assert.equal(paid.booster_id, w.admin);
  const r = await call(account, { cookie: w.as(w.admin) });
  assert.deepEqual(r.json.assigned.map(o => o.id), [paid.id]);
  assert.equal((await accountPost(w, w.admin, { action: 'start', order_id: paid.id })).json.status, 'active');
  w.fake.profile(w.admin).banned = true;                                           // a suspended admin is not a valid pick anyway
  assert.equal((await call(admin, { url: '/api/admin?view=boosters', cookie: w.as(w.admin) })).status, 403);
  w.fake.profile(w.admin).banned = false;
  const other = w.fake.addUser({ email: 'boss2@example.com', role: 'admin', name: 'Boss Two', banned: true });
  assert.equal((await adminPost(w, { action: 'assign', order_id: paid.id, booster_id: other })).status, 400);
});

test('the whole road: the booster starts and delivers, the customer sends it back once, then confirms', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  const go = async (who, action, extra) => { const r = await accountPost(w, who, { action, order_id: o.id, ...extra }); assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.json)}`); assert.deepEqual(r.json, { ok: true, status: o.status }); return o.status; };
  assert.equal(await go(w.booster, 'start'), 'active');
  assert.equal(await go(w.booster, 'deliver'), 'delivered'); assert.ok(o.delivered_at);
  const seen = (await call(account, { cookie: w.as(w.customer) })).json.orders[0];
  assert.equal(Date.parse(seen.auto_close_at) - Date.parse(seen.delivered_at), 3 * 864e5);
  assert.equal(await go(w.customer, 'reopen', { reason: '  Manca ancora\u0000 un livello ' }), 'active'); assert.equal(o.delivered_at, null);
  assert.deepEqual(w.fake.tables.order_messages.map(m => [m.sender_id, m.body]), [[w.customer, 'Manca ancora  un livello']]);
  assert.equal((await call(account, { cookie: w.as(w.booster) })).json.assigned[0].unread, 1);
  assert.equal(await go(w.booster, 'deliver'), 'delivered');
  assert.equal(await go(w.customer, 'confirm'), 'completed'); assert.ok(o.completed_at);
  assert.deepEqual(w.fake.events(o.id), ['started', 'delivered', 'reopened', 'delivered', 'completed']);
  assert.deepEqual(w.fake.tables.order_events.at(-1).data, { by: 'customer' });
  assert.equal(w.discord.length, 4);
  assert.match(w.discord[1], /non è finito/); assert.ok(!w.discord.some(t => /Manca ancora/.test(t)));   // the text stays on the site
});

test('each step belongs to one side: everybody else gets the same 404 as for an order that does not exist', async () => {
  const w = world();
  const zen = w.fake.addUser({ email: 'zen@example.com', role: 'booster', name: 'Zen' }), nosy = w.fake.addUser({ email: 'nosy@example.com' });
  const o = w.fake.addOrder({ user_id: w.customer, status: 'delivered', booster_id: w.booster, delivered_at: new Date().toISOString() });
  const tries = [[w.customer, 'start'], [w.customer, 'deliver'], [w.booster, 'confirm'], [w.booster, 'reopen'], [zen, 'start'], [zen, 'deliver'], [nosy, 'confirm'], [nosy, 'reopen'], [w.admin, 'confirm']];
  for (const [who, action] of tries) for (const order_id of [o.id, crypto.randomUUID(), 'x', null]) {
    const r = await accountPost(w, who, { action, order_id, reason: 'un motivo valido' });
    assert.equal(r.status, 404, `${action} ${order_id}`); assert.deepEqual(r.json, { error: 'Ordine non trovato.' });
  }
  w.fake.profile(w.booster).role = 'customer';                                     // no longer a booster: no more work on it
  o.status = 'assigned';
  assert.equal((await accountPost(w, w.booster, { action: 'start', order_id: o.id })).status, 404);
  assert.equal((await call(account, { method: 'POST', body: { action: 'confirm', order_id: o.id }, cookie: w.as(w.customer), csrf: false })).status, 403);
  assert.equal((await accountPost(w, w.customer, { action: 'refund', order_id: o.id })).status, 400);
  assert.equal(o.status, 'assigned'); assert.equal(w.fake.tables.order_messages.length, 0);
});

test('steps out of order are refused, and a double click takes the step once', async () => {
  const w = world();
  const o = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  for (const [who, action] of [[w.booster, 'deliver'], [w.customer, 'confirm'], [w.customer, 'reopen']]) assert.equal((await accountPost(w, who, { action, order_id: o.id, reason: 'un motivo valido' })).status, 409, action);
  const twice = await Promise.all([1, 2].map(() => accountPost(w, w.booster, { action: 'start', order_id: o.id })));
  assert.deepEqual(twice.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(w.fake.events(o.id), ['started']);
  assert.equal((await accountPost(w, w.customer, { action: 'confirm', order_id: o.id })).json.status, 'completed');   // the customer may close it before the booster says so
});

test('reopen needs a real reason, and never one with a password in it', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'delivered', booster_id: w.booster, delivered_at: new Date().toISOString() });
  for (const reason of [undefined, '', '   no  ', 'x'.repeat(501), 'la password è gatto99', { a: 1 }]) assert.equal((await accountPost(w, w.customer, { action: 'reopen', order_id: o.id, reason })).status, 400, JSON.stringify(reason));
  assert.equal(o.status, 'delivered'); assert.equal(w.fake.tables.order_messages.length, 0);
  delete w.fake.tables.order_messages;                                             // no chat yet: the order still goes back to work
  const quiet = console.error; console.error = () => {};
  try { assert.equal((await accountPost(w, w.customer, { action: 'reopen', order_id: o.id, reason: 'manca un livello' })).status, 200); } finally { console.error = quiet; }
  assert.equal(w.fake.tables.order_events.at(-1).data.reason, 'manca un livello');
});

test('a delivered order closes by itself after three days, once, whoever looks first', async () => {
  const w = world();
  const old = w.fake.addOrder({ user_id: w.customer, status: 'delivered', booster_id: w.booster, delivered_at: daysAgo(3.1) });
  const fresh = w.fake.addOrder({ user_id: w.customer, status: 'delivered', booster_id: w.booster, delivered_at: daysAgo(2.9) });
  const cookie = w.as(w.customer);
  await Promise.all([call(account, { cookie }), call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.admin) })]);
  assert.equal(old.status, 'completed'); assert.ok(old.completed_at); assert.equal(fresh.status, 'delivered');
  assert.deepEqual(w.fake.tables.order_events.map(e => [e.order_id, e.type, e.data.by, e.actor_id]), [[old.id, 'completed', 'auto', null]]);
  const byId = Object.fromEntries((await call(account, { cookie })).json.orders.map(o => [o.id, o]));
  assert.equal(byId[old.id].auto_close_at, null); assert.ok(byId[fresh.id].auto_close_at);
});

// ---------------- the admin: steps on somebody's behalf, refunds, cancel ----------------
test('the admin can take every step, and close an order at any point after the payment', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster });
  for (const [action, status] of [['start', 'active'], ['deliver', 'delivered'], ['complete', 'completed']]) { assert.equal((await adminPost(w, { action, order_id: o.id })).status, 200, action); assert.equal(o.status, status); }
  assert.deepEqual(w.fake.tables.order_events.at(-1).data, { by: 'admin' });
  for (const status of ['paid', 'assigned', 'active']) { const x = w.fake.addOrder({ user_id: w.customer, status }); assert.equal((await adminPost(w, { action: 'complete', order_id: x.id })).status, 200); assert.equal(x.status, 'completed'); }
  for (const status of ['pending', 'completed', 'refunded', 'canceled']) { const x = w.fake.addOrder({ user_id: w.customer, status }); assert.equal((await adminPost(w, { action: 'complete', order_id: x.id })).status, 409, status); }
  assert.equal(w.stripe.length, 0);                                                // no step moves money
});

const give = (w, o, amount_cents) => adminPost(w, { action: 'refund', order_id: o.id, amount_cents });
const refundCalls = w => w.stripe.filter(c => c.url.endsWith('/v1/refunds'));

test('refund: everything back from any state after the payment, on Stripe and on PayPal', async () => {
  const w = world();
  for (const status of ['paid', 'assigned', 'active', 'delivered', 'completed']) {
    const o = w.fake.addOrder({ user_id: w.customer, status, booster_id: w.booster });
    assert.equal((await give(w, o, 1440)).status, 200, status);
    assert.equal(o.status, 'refunded'); assert.equal(o.refunded_cents, 1440); assert.equal(o.refund_pending_cents, null); assert.ok(o.refunded_at);
    const { init } = refundCalls(w).at(-1), form = new URLSearchParams(String(init.body));
    assert.equal(form.get('payment_intent'), 'pi_test_1'); assert.equal(form.get('amount'), '1440'); assert.equal(form.get('metadata[order_id]'), o.id);
    assert.equal(init.headers['Idempotency-Key'], `aerial-refund-${o.id}-0-1440-0`);
    const again = await give(w, o, 1); assert.equal(again.status, 409); assert.match(again.json.error, /già stato rimborsato/);
  }
  const p = w.fake.addOrder({ user_id: w.customer, method: 'paypal', stripe_payment_intent: null, paypal_capture_id: 'CAP123456789' });
  assert.equal((await give(w, p, 1440)).status, 200);
  const call1 = w.paypal.at(-1);
  assert.match(call1.url, /\/v2\/payments\/captures\/CAP123456789\/refund$/);
  assert.deepEqual(JSON.parse(call1.init.body), { amount: { value: '14.40', currency_code: 'EUR' } });
  assert.equal(call1.init.headers['PayPal-Request-Id'], `aerial-refund-${p.id}-0-1440-0`);
  assert.match(w.discord.at(-1), /rimborsati 14\.40 €/);
});

test('refund: a part closes the order, more can follow, never more than was paid', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  for (const bad of [0, -5, 1441, 3.5, '800', null, undefined, NaN]) assert.equal((await give(w, o, bad)).status, 400, String(bad));
  assert.equal((await give(w, o, 800)).status, 200);
  assert.equal(o.status, 'completed'); assert.equal(o.refunded_cents, 800); assert.ok(o.completed_at);
  assert.deepEqual(w.fake.tables.order_events.map(e => [e.type, e.data]), [['refunded', { cents: 800 }], ['completed', { by: 'refund' }]]);
  assert.equal((await call(account, { cookie: w.as(w.customer) })).json.orders[0].refunded_cents, 800);
  assert.equal((await give(w, o, 641)).status, 400);
  assert.equal((await give(w, o, 640)).status, 200);
  assert.equal(o.status, 'refunded'); assert.equal(o.refunded_cents, 1440);
  assert.equal(refundCalls(w)[1].init.headers['Idempotency-Key'], `aerial-refund-${o.id}-800-640-0`);
  assert.deepEqual(w.fake.events(o.id), ['refunded', 'completed', 'refunded']);
});

test('refund: only an admin, only a paid order; orders from the old system are sent to Stripe or PayPal', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  for (const who of [w.customer, w.booster]) assert.equal((await adminPost(w, { action: 'refund', order_id: o.id, amount_cents: 100 }, who)).status, 403);
  for (const status of ['pending', 'canceled']) assert.equal((await give(w, w.fake.addOrder({ user_id: w.customer, status }), 100)).status, 409, status);
  const legacy = w.fake.addOrder({ user_id: w.customer, status: 'completed', paid_at: null });
  const r = await give(w, legacy, 100); assert.equal(r.status, 409); assert.match(r.json.error, /vecchio sistema/);
  const held = w.fake.addOrder({ user_id: w.customer, status: 'assigned', booster_id: w.booster, paid_at: null });   // money held, never taken
  for (const [who, action] of [[w.booster, 'start']]) assert.equal((await accountPost(w, who, { action, order_id: held.id })).status, 409);
  assert.equal((await adminPost(w, { action: 'complete', order_id: held.id })).status, 409);
  assert.equal(w.stripe.length, 0); assert.equal(held.status, 'assigned');
});

test('refund: two admins at once, or a double click, refund once', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  const both = await Promise.all([give(w, o, 500), give(w, o, 500), give(w, o, 700)]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409, 409]);
  assert.equal(refundCalls(w).length, 1); assert.ok([500, 700].includes(o.refunded_cents));
});

test('refund: a refusal changes nothing, is written down, and the next try is a new request', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  w.stripeFails = true;
  const r = await give(w, o, 500);
  assert.equal(r.status, 502); assert.match(r.json.error, /^Rimborso non riuscito: .*declined/);
  assert.equal(o.status, 'active'); assert.equal(o.refunded_cents, 0); assert.equal(o.refund_pending_cents, null);
  assert.deepEqual(w.fake.events(o.id), ['refund_failed']);
  w.stripeFails = false;
  assert.equal((await give(w, o, 500)).status, 200);                                 // straight away, no waiting
  assert.equal(refundCalls(w).at(-1).init.headers['Idempotency-Key'], `aerial-refund-${o.id}-0-500-1`);   // Stripe repeats its answer for an old key
});

test('refund: when Stripe does not answer the money may have moved, so only the same refund can be tried again', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster });
  const quiet = console.error; console.error = () => {};
  try {
    w.stripeSilent = true;                                                          // it goes through, and we never hear back
    const r = await give(w, o, 500);
    assert.equal(r.status, 502); assert.match(r.json.error, /Non sappiamo/);
    assert.equal(o.refund_pending_cents, 500); assert.equal(o.refunded_cents, 0); assert.deepEqual(w.fake.events(o.id), []);
    const listed = async () => (await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.admin) })).json.orders[0];
    assert.deepEqual([(await listed()).refund_pending_cents, (await listed()).refund_retry], [500, false]);
    assert.equal((await give(w, o, 500)).status, 409);                              // too soon
    o.updated_at = new Date(Date.now() - 3 * 60e3).toISOString();
    assert.equal((await listed()).refund_retry, true);
    assert.match((await give(w, o, 600)).json.error, /stesso importo/);
    w.stripeSilent = false;
    const [a, b] = await Promise.all([give(w, o, 500), give(w, o, 500)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  } finally { console.error = quiet; }
  assert.equal(o.refunded_cents, 500); assert.equal(o.status, 'completed');
  assert.equal(refundCalls(w).length, 1); assert.equal(w.refundsMade.length, 1);    // the retry found the first one among Stripe's refunds
});

test('refund: a retry that finds nothing at Stripe asks again with the same key; one that cannot ask stays open', async () => {
  const w = world(), o = w.fake.addOrder({ user_id: w.customer, status: 'active', booster_id: w.booster, refund_pending_cents: 500, updated_at: new Date(Date.now() - 3 * 60e3).toISOString() });
  const quiet = console.error, key = process.env.STRIPE_SECRET_KEY; console.error = () => {};
  try {
    delete process.env.STRIPE_SECRET_KEY;                                           // we could not even ask: the first request is still unexplained
    assert.match((await give(w, o, 500)).json.error, /Non sappiamo/);
    assert.equal(o.refund_pending_cents, 500); assert.deepEqual(w.fake.events(o.id), []);
  } finally { process.env.STRIPE_SECRET_KEY = key; console.error = quiet; }
  o.updated_at = new Date(Date.now() - 3 * 60e3).toISOString();
  assert.equal((await give(w, o, 500)).status, 200);
  assert.equal(refundCalls(w)[0].init.headers['Idempotency-Key'], `aerial-refund-${o.id}-0-500-0`);
});

test('cancel: only before the payment, and the payment page is closed first', async () => {
  const w = world();
  const a = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_session_id: 'cs_test_1', stripe_payment_intent: null });
  assert.equal((await adminPost(w, { action: 'cancel', order_id: a.id })).status, 200);
  assert.equal(a.status, 'canceled'); assert.ok(a.canceled_at);
  assert.equal(w.stripe[0].url, 'https://api.stripe.com/v1/checkout/sessions/cs_test_1/expire');
  w.sessionPaid = true;
  const b = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_session_id: 'cs_test_2', stripe_payment_intent: null });
  const late = await adminPost(w, { action: 'cancel', order_id: b.id });
  assert.equal(late.status, 409); assert.match(late.json.error, /appena pagato/); assert.equal(b.status, 'pending');
  for (const status of ['paid', 'active', 'completed', 'refunded']) {
    const r = await adminPost(w, { action: 'cancel', order_id: w.fake.addOrder({ user_id: w.customer, status }).id });
    assert.equal(r.status, 409, status); assert.match(r.json.error, /usa il rimborso/);
  }
});

test('GET /api/auth says whether PayPal can be offered', async () => {
  world();
  assert.equal((await call(auth)).json.paypal, true);
  const keep = process.env.PAYPAL_CLIENT_ID; delete process.env.PAYPAL_CLIENT_ID;
  try { assert.equal((await call(auth)).json.paypal, false); } finally { process.env.PAYPAL_CLIENT_ID = keep; }
});

test('admin lists orders with customer and booster, filters by status and search, and shows the history', async () => {
  const w = world();
  const a = w.fake.addOrder({ user_id: w.customer, status: 'paid', title: 'Boost Platino → Diamante', epic: 'FlyingPlayer' });
  w.fake.addOrder({ user_id: w.customer, status: 'completed', booster_id: w.booster, title: 'Coaching 5 sessioni' });
  const cookie = w.as(w.admin);
  const all = await call(admin, { url: '/api/admin?view=orders', cookie });
  assert.equal(all.json.orders.length, 2);
  assert.deepEqual(all.json.counts, { pending: 0, paid: 1, assigned: 0, active: 0, delivered: 0, completed: 1, refunded: 0, canceled: 0 });
  const open = await call(admin, { url: '/api/admin?view=orders&status=paid', cookie });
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
  w.fake.addOrder({ user_id: other, status: 'paid' });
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
  w.fake.addOrder({ user_id: w.customer, status: 'paid' });                      // not assigned to them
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
  assert.deepEqual(me.json, { enabled: false, user: null, paypal: true, deal: null });
  assert.equal((await call(admin, { url: '/api/admin?view=orders' })).status, 503);
  global.fetch = async () => res(200, { id: 'cs_g', url: 'https://checkout.stripe.com/c/pay/cs_g' });
  const r = await call(checkout, { method: 'POST', body: checkoutBody({ email: 'guest@example.com' }), csrf: false });
  assert.equal(r.status, 200); assert.equal(r.json.url, 'https://checkout.stripe.com/c/pay/cs_g');
});
