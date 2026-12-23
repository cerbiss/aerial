// The hardening: shared rate limits, weak passwords, sessions ended after a reset, Stripe totals that must
// match, the canonical site address, the audit log and the cached health check. Run: node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { FakeSupabase, res } = require('./fake-supabase.js');

process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_t';
process.env.ORDER_WEBHOOK_URL = 'https://discord.test/hook';

const auth = require('../server/api/auth.js');
const account = require('../server/api/account.js');
const admin = require('../server/api/admin.js');
const checkout = require('../server/api/checkout.js');
const health = require('../server/api/health.js');
const webhook = require('../server/api/stripe-webhook.js');
const memory = require('../server/ratelimit.js');
const limit = require('../server/api/_lib/limit.js');
const { isWeak } = require('../server/api/_lib/passwords.js');
const { siteUrl } = require('../server/api/_lib/pay.js');
const { nodeRoute } = require('../server/adapter.js');

function mockRes() {
  return { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
}
async function call(handler, { method = 'GET', url = '/', body, cookie, headers = {}, host = 'aerial.test' } = {}) {
  const r = mockRes();
  await handler({ method, url, headers: { host, ...(cookie ? { cookie } : {}), ...(method !== 'GET' ? { 'x-requested-with': 'aerial' } : {}), ...headers }, body }, r);
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, headers: r.headers };
}
const cookieOf = setCookie => [].concat(setCookie || []).map(c => c.split(';')[0]).join('; ');
const from = ip => ({ 'x-forwarded-for': ip });

function world(opts) {
  memory.reset(); health.reset();
  const fake = new FakeSupabase(opts).install();
  const w = { fake, discord: [] };
  fake.other = async (url, init = {}) => {
    if (new URL(url).hostname === 'discord.test') { w.discord.push(JSON.parse(init.body).content); return res(204, null); }
    if (url.endsWith('/v1/checkout/sessions')) return res(200, { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    return res(404, { error: 'unmocked ' + url });
  };
  w.as = id => fake.token(id).cookie;
  w.admin = fake.addUser({ email: 'boss@example.com', role: 'admin', name: 'Boss' });
  w.booster = fake.addUser({ email: 'ace@example.com', role: 'booster', name: 'Ace' });
  w.customer = fake.addUser({ email: 'player@example.com', role: 'customer', name: 'Player' });
  w.other = fake.addUser({ email: 'other@example.com', role: 'customer', name: 'Other' });
  return w;
}
const post = (handler, body, headers) => call(handler, { method: 'POST', body, headers });

// ---------------- rate limits ----------------
test('login: 8 tries per address and email in ten minutes, then 429; the real owner elsewhere still gets in', async () => {
  const w = world();
  const bad = { action: 'login', email: 'player@example.com', password: 'wrong-password' };
  for (let i = 0; i < 8; i++) assert.equal((await post(auth, bad, from('203.0.113.7'))).status, 401);
  const blocked = await post(auth, bad, from('203.0.113.7'));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  const owner = await post(auth, { ...bad, password: 'correct horse 1' }, from('198.51.100.9'));
  assert.equal(owner.status, 200);
  assert.ok(w.fake.limits.size > 0);
});

test('login: one address is capped at 30 tries in ten minutes whatever the emails', async () => {
  world();
  for (let i = 0; i < 30; i++) assert.equal((await post(auth, { action: 'login', email: `u${i}@example.com`, password: 'wrong-password' }, from('203.0.113.8'))).status, 401);
  assert.equal((await post(auth, { action: 'login', email: 'u31@example.com', password: 'wrong-password' }, from('203.0.113.8'))).status, 429);
});

test('the limiter stores only hashes: no email or address ever sits in the table', async () => {
  const w = world();
  await post(auth, { action: 'login', email: 'player@example.com', password: 'wrong-password' }, from('203.0.113.7'));
  await post(auth, { action: 'recover', email: 'player@example.com' }, from('203.0.113.7'));
  const keys = [...w.fake.limits.keys()];
  assert.ok(keys.length >= 4, keys.join());
  for (const k of keys) { assert.match(k, /^(login|recover):[0-9a-f]{32}$/); assert.ok(!/player|203|example/.test(k)); }
});

test('without the shared limiter installed the in-memory one still enforces the limits', async () => {
  const w = world();
  w.fake.rpcMissing = true;
  const quiet = console.error; console.error = () => {};
  try {
    const bad = { action: 'login', email: 'player@example.com', password: 'wrong-password' };
    for (let i = 0; i < 8; i++) assert.equal((await post(auth, bad, from('203.0.113.7'))).status, 401);
    assert.equal((await post(auth, bad, from('203.0.113.7'))).status, 429);
  } finally { console.error = quiet; }
});

test('sign up: five new accounts an hour from one address', async () => {
  world();
  const make = i => ({ action: 'signup', email: `new${i}@example.com`, password: 'a-long-passphrase-9', consent: true });
  for (let i = 0; i < 5; i++) assert.equal((await post(auth, make(i), from('203.0.113.20'))).status, 200);
  assert.equal((await post(auth, make(6), from('203.0.113.20'))).status, 429);
  assert.equal((await post(auth, make(7), from('203.0.113.21'))).status, 200);   // another address is not affected
});

test('password recovery: three emails an hour per mailbox, and the answer never says whether the account exists', async () => {
  const w = world();
  const ask = (email, ip) => post(auth, { action: 'recover', email }, from(ip));
  for (let i = 0; i < 3; i++) assert.equal((await ask('player@example.com', `203.0.113.${30 + i}`)).status, 200);
  assert.equal((await ask('player@example.com', '203.0.113.40')).status, 429);
  const stranger = await ask('nobody@example.com', '203.0.113.41');
  assert.equal(stranger.status, 200); assert.deepEqual(stranger.json, { ok: true });
  assert.equal(w.fake.mail.filter(m => m.to === 'player@example.com').length, 3);
});

test('checkout: twelve payment pages an hour per account, and another account is not affected', async () => {
  const w = world();
  const body = { order: { kind: 'boost', from: 10, to: 14, playlist: '2v2', extras: [] }, epic: 'Player One', method: 'stripe', consent: true, from: { how: 'other' } };
  for (let i = 0; i < 12; i++) assert.equal((await call(checkout, { method: 'POST', body, cookie: w.as(w.customer) })).status, 200, `call ${i + 1}`);
  const blocked = await call(checkout, { method: 'POST', body, cookie: w.as(w.customer) });
  assert.equal(blocked.status, 429); assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal(w.fake.tables.orders.filter(o => o.user_id === w.customer).length, 12);
  assert.equal((await call(checkout, { method: 'POST', body, cookie: w.as(w.other) })).status, 200);
});

test('limit.check counts per scope and per key, and reports when to retry', async () => {
  world();
  const seen = [];
  for (let i = 0; i < 4; i++) seen.push((await limit.check('x', 'a', 3, 60)).ok);
  assert.deepEqual(seen, [true, true, true, false]);
  assert.equal((await limit.check('x', 'b', 3, 60)).ok, true);
  assert.equal((await limit.check('y', 'a', 3, 60)).ok, true);
  const r = await limit.check('x', 'a', 3, 60);
  assert.ok(r.retryAfter >= 1 && r.retryAfter <= 60);
});

test('reads are counted separately from writes and can be capped too', async () => {
  memory.reset();
  const echo = async (req, r) => { r.statusCode = 200; r.setHeader('Content-Type', 'application/json'); r.end('{}'); };
  const route = nodeRoute(echo, { name: 'rl2', limit: { max: 5, windowMs: 60_000 }, readLimit: { max: 2, windowMs: 60_000 } });
  const get = () => route(new Request('https://aerial.test/api/x', { headers: { 'x-forwarded-for': '203.0.113.50' } }));
  assert.equal((await get()).status, 200);
  assert.equal((await get()).status, 200);
  const blocked = await get();
  assert.equal(blocked.status, 429); assert.ok(blocked.headers.get('retry-after'));
  const write = await route(new Request('https://aerial.test/api/x', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.50', 'content-type': 'application/json' }, body: '{}' }));
  assert.equal(write.status, 200);   // the write budget is its own
  memory.reset();
});

// ---------------- passwords ----------------
test('weak passwords are refused: common ones, runs, repeats, and ones built from the email', () => {
  for (const p of ['password', 'Password123', 'qwerty123', '12345678', '123456789', 'abcdefgh', 'qwertyui', 'aaaaaaaa', 'iloveyou', 'ciaociao1', 'rocketleague']) assert.equal(isWeak(p), true, p);
  assert.equal(isWeak('player123', 'player@example.com'), true);
  assert.equal(isWeak('player@example.com', 'player@example.com'), true);
  for (const p of ['a-long-passphrase-9', 'correct horse battery', 'Zx9!kLm2#pQ', 'maglia-rossa-4-ever']) assert.equal(isWeak(p, 'player@example.com'), false, p);
});

test('sign up and password reset both refuse a weak password with a readable message', async () => {
  const w = world();
  for (const password of ['password123', '12345678', 'player123']) {
    const r = await post(auth, { action: 'signup', email: 'player@example.org', password, consent: true });
    assert.equal(r.status, 400, password);
    assert.match(r.json.error, /troppo comune|indovinare/);
  }
  const link = w.fake.token(w.customer);
  const r = await post(auth, { action: 'reset', access_token: link.at, refresh_token: link.rt, password: 'qwerty123' });
  assert.equal(r.status, 400);
  assert.equal(w.fake.users.get(w.customer).password, 'correct horse 1');   // untouched
});

// ---------------- sessions ----------------
test('resetting the password ends every other session of the account and keeps the new one', async () => {
  const w = world();
  const stolen = w.fake.token(w.customer);   // a session somebody else holds
  const link = w.fake.token(w.customer);     // the session the reset link opens
  assert.equal((await call(account, { cookie: stolen.cookie })).status, 200);
  const r = await post(auth, { action: 'reset', access_token: link.at, refresh_token: link.rt, password: 'a-fresh-long-passphrase' });
  assert.equal(r.status, 200);
  assert.equal(w.fake.users.get(w.customer).password, 'a-fresh-long-passphrase');
  assert.equal((await call(account, { cookie: stolen.cookie })).status, 401);           // the old one is dead, refresh token included
  assert.equal((await call(account, { cookie: cookieOf(r.headers['set-cookie']) })).status, 200);
});

// ---------------- Stripe webhook ----------------
const signed = (raw, secret = 'whsec_t', t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
function webhookReq(event) {
  const raw = JSON.stringify(event);
  return Object.assign(Readable.from([Buffer.from(raw)]), { method: 'POST', headers: { host: 'aerial.test', 'stripe-signature': signed(raw) } });
}
const completed = (orderId, extra = {}) => ({ type: 'checkout.session.completed', data: { object: {
  id: 'cs_test_1', payment_intent: 'pi_test_1', payment_status: 'paid', amount_total: 1440, currency: 'eur', customer_email: 'player@example.com',
  metadata: { order_id: orderId, order: 'Boost', epic: 'Player One' }, ...extra } } });
async function deliver(event) { const r = mockRes(); await webhook(webhookReq(event), r); return r.statusCode; }

test('webhook signature: any of several v1 values may match (a rolled secret), garbage and old timestamps may not', () => {
  const raw = '{"a":1}', t = Math.floor(Date.now() / 1000);
  const good = signed(raw, 'whsec_t', t).split('v1=')[1], bad = 'f'.repeat(64);
  assert.equal(webhook.verify(raw, `t=${t},v1=${bad},v1=${good}`, 'whsec_t'), true);
  assert.equal(webhook.verify(raw, `t=${t},v1=${good},v1=${bad}`, 'whsec_t'), true);
  assert.equal(webhook.verify(raw, `t=${t},v1=${bad}`, 'whsec_t'), false);
  assert.equal(webhook.verify(raw, `t=${t},v1=${good}`, 'whsec_other'), false);
  assert.equal(webhook.verify(raw, `v1=${good}`, 'whsec_t'), false);
  assert.equal(webhook.verify(raw, `t=${t - 3600},v1=${signed(raw, 'whsec_t', t - 3600).split('v1=')[1]}`, 'whsec_t'), false);
  assert.equal(webhook.verify(raw, `t=${t},v1=`, 'whsec_t'), false);
  assert.equal(webhook.verify(raw, '', 'whsec_t'), false);
});

test('webhook: a Stripe total that differs from the order never marks it paid, and raises an alarm', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'pending', amount_cents: 1440, stripe_payment_intent: null });
  assert.equal(await deliver(completed(row.id, { amount_total: 100 })), 200);
  assert.equal(row.status, 'pending');
  assert.equal(await deliver(completed(row.id, { currency: 'usd' })), 200);
  assert.equal(row.status, 'pending');
  assert.equal(w.discord.length, 2);
  assert.match(w.discord[0], new RegExp(`⚠️ ORDINE #${row.number}: .*non corrisponde.*14\\.40.*1\\.00`));
  // the right total goes through as before, and a retry of it raises no alarm
  assert.equal(await deliver(completed(row.id)), 200);
  assert.equal(row.status, 'paid');
  assert.equal(await deliver(completed(row.id)), 200);
  assert.equal(w.discord.length, 3);
  assert.match(w.discord[2], /Nuovo ordine/);
});

test('webhook: a finished session whose money is not in yet leaves the order pending and says so', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'pending', stripe_payment_intent: null });
  for (const payment_status of ['unpaid', undefined, 'no_payment_required']) assert.equal(await deliver(completed(row.id, { payment_status })), 200);
  assert.equal(row.status, 'pending'); assert.equal(row.paid_at, null);
  assert.equal(w.discord.length, 3); assert.match(w.discord[0], /non è ancora confermato: non assegnarlo/);
});

test('webhook: money that arrives on a canceled or unknown order is flagged for a refund, not lost', async () => {
  const w = world();
  const row = w.fake.addOrder({ user_id: w.customer, status: 'canceled', stripe_payment_intent: null });
  assert.equal(await deliver(completed(row.id)), 200);
  assert.equal(row.status, 'canceled');
  assert.match(w.discord[0], /era stato annullato: rimborsalo da Stripe.*14\.40 EUR/);
  assert.equal(await deliver(completed(crypto.randomUUID())), 200);
  assert.match(w.discord[1], /non risulta nel database/);
});

// ---------------- address, health, audit ----------------
test('the site address in production never comes from request headers', () => {
  const keep = { SITE_URL: process.env.SITE_URL, VERCEL_ENV: process.env.VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL };
  const forged = { headers: { host: 'evil.test', 'x-forwarded-host': 'evil.test' } };
  try {
    delete process.env.SITE_URL;
    delete process.env.VERCEL_ENV; delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    assert.equal(siteUrl({ headers: { host: 'localhost:3000' } }), 'https://localhost:3000');   // local runs and previews use the host
    process.env.VERCEL_ENV = 'production'; process.env.VERCEL_PROJECT_PRODUCTION_URL = 'aerialrl.vercel.app';
    assert.equal(siteUrl(forged), 'https://aerialrl.vercel.app');
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'evil.test/path?x=1';   // anything that is not a bare domain is ignored
    assert.equal(siteUrl(forged), 'https://evil.test');
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'aerialrl.vercel.app';
    process.env.SITE_URL = 'https://www.example.com/';
    assert.equal(siteUrl(forged), 'https://www.example.com');                                    // an explicit SITE_URL wins
  } finally {
    for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('health asks the database at most once every ten seconds', async () => {
  const w = world();
  const real = global.fetch; let queries = 0;
  global.fetch = (u, i) => { if (String(u).includes('/rest/v1/profiles')) queries += 1; return real(u, i); };
  try {
    for (let i = 0; i < 5; i++) { const r = await call(health); assert.equal(r.status, 200); assert.deepEqual(r.json, { ok: true, database: 'ok' }); }
    assert.equal(queries, 1);
    health.reset();
    await call(health);
    assert.equal(queries, 2);
  } finally { global.fetch = real; }
  assert.ok(w);
});

test('role and suspension changes are written to the audit log, with who did it', async () => {
  const w = world();
  const act = body => call(admin, { method: 'POST', body, cookie: w.as(w.admin) });
  assert.equal((await act({ action: 'set_role', user_id: w.customer, role: 'booster' })).status, 200);
  assert.equal((await act({ action: 'set_banned', user_id: w.other, banned: true })).status, 200);
  const log = w.fake.tables.audit_log;
  assert.equal(log.length, 2);
  assert.deepEqual(log.map(l => [l.action, l.actor_id, l.target_id]), [['set_role', w.admin, w.customer], ['set_banned', w.admin, w.other]]);
  assert.deepEqual(log[0].data, { from: 'customer', to: 'booster' });
  assert.deepEqual(log[1].data, { banned: true });
  // refused changes leave no trace
  assert.equal((await act({ action: 'set_role', user_id: w.admin, role: 'customer' })).status, 400);
  assert.equal(log.length, 2);
});

// ---------------- visitor address forwarding to Supabase Auth (off unless SUPABASE_FORWARD_IP=1) ----------------
test('by default Supabase Auth sees no visitor address; with SUPABASE_FORWARD_IP=1 sign-in carries it, with the secret key', async () => {
  const w = world();
  const login = ip => post(auth, { action: 'login', email: 'player@example.com', password: 'correct horse 1' }, from(ip));
  assert.equal((await login('203.0.113.60')).status, 200);
  const off = w.fake.authCalls.find(c => c.path.endsWith('/token'));
  assert.equal(off.apikey, 'sb_publishable_test'); assert.equal(off.forwardedFor, undefined);

  process.env.SUPABASE_FORWARD_IP = '1';
  try {
    w.fake.authCalls.length = 0;
    assert.equal((await login('203.0.113.61')).status, 200);
    const on = w.fake.authCalls.find(c => c.path.endsWith('/token'));
    assert.equal(on.apikey, 'sb_secret_test'); assert.equal(on.forwardedFor, '203.0.113.61');
    // an address that is not one (here: no header at all, so "unknown") is never forwarded, and calls that
    // carry a user's token keep using the publishable key
    w.fake.authCalls.length = 0;
    assert.equal((await call(auth, { method: 'POST', body: { action: 'login', email: 'player@example.com', password: 'correct horse 1' } })).status, 200);
    assert.equal(w.fake.authCalls.find(c => c.path.endsWith('/token')).forwardedFor, undefined);
    assert.equal((await call(account, { cookie: w.as(w.customer) })).status, 200);
    const user = w.fake.authCalls.find(c => c.path.endsWith('/user'));
    assert.equal(user.apikey, 'sb_publishable_test'); assert.equal(user.forwardedFor, undefined);
  } finally { delete process.env.SUPABASE_FORWARD_IP; }
});

test('if Supabase refuses the forwarded-address call, sign-in still works the ordinary way', async () => {
  const w = world();
  w.fake.refuseForwarded = true;
  const spy = console.error; const logged = []; console.error = (...a) => logged.push(a.join(' '));
  process.env.SUPABASE_FORWARD_IP = '1';
  try {
    const ok = await post(auth, { action: 'login', email: 'player@example.com', password: 'correct horse 1' }, from('203.0.113.70'));
    assert.equal(ok.status, 200);
    const calls = w.fake.authCalls.filter(c => c.path.endsWith('/token'));
    assert.equal(calls.length, 2);
    assert.equal(calls[0].apikey, 'sb_secret_test'); assert.equal(calls[1].apikey, 'sb_publishable_test');
    assert.equal(calls[1].forwardedFor, undefined);
    // a wrong password is still a plain "wrong password", not a retry loop
    const bad = await post(auth, { action: 'login', email: 'player@example.com', password: 'nope-nope-1' }, from('203.0.113.71'));
    assert.ok(bad.status >= 400 && bad.status < 500);
  } finally { delete process.env.SUPABASE_FORWARD_IP; console.error = spy; }
  assert.ok(logged.some(l => /refused the forwarded-IP call/.test(l)));
});
