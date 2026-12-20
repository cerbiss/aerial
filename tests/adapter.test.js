// The layer between Next.js route handlers (Request/Response) and the Node-style handlers in server/api:
// cookies, body limits, rate limits, signed webhooks, errors and deadlines.
// Run: node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeSupabase } = require('./fake-supabase.js');

process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_t';

const { nodeRoute } = require('../server/adapter.js');
const { timedFetch } = require('../server/api/_lib/net.js');
const ratelimit = require('../server/ratelimit.js');
const health = require('../server/api/health.js');
const auth = require('../server/api/auth.js');
const webhook = require('../server/api/stripe-webhook.js');

const url = p => `https://aerial.test${p}`;
const post = (path, body, headers = {}) => new Request(url(path), {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-requested-with': 'aerial', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const echo = async (req, res) => { res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ body: req.body, method: req.method, url: req.url })); };

test('health answers 200 when the database answers, and says nothing else', async () => {
  new FakeSupabase().install();
  const r = await nodeRoute(health, { name: 'health' })(new Request(url('/api/health')));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, database: 'ok' });
});

test('login through the route: JSON in, two HttpOnly cookies out', async () => {
  const fake = new FakeSupabase().install();
  fake.addUser({ email: 'a@example.com', password: 'correct horse 1', name: 'Ann' });
  const r = await nodeRoute(auth, { name: 'auth' })(post('/api/auth', { action: 'login', email: 'a@example.com', password: 'correct horse 1' }));
  assert.equal(r.status, 200);
  const cookies = r.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.every(c => /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)));
  assert.equal((await r.json()).user.email, 'a@example.com');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('the handler sees method, path with query, headers and the parsed body', async () => {
  const r = await nodeRoute(echo)(post('/api/x?token=ABC', { a: 1 }, { 'X-Custom': 'yes' }));
  assert.deepEqual(await r.json(), { body: { a: 1 }, method: 'POST', url: '/api/x?token=ABC' });
});

test('a body over the limit is refused with 413, broken JSON with 400', async () => {
  const route = nodeRoute(echo, { maxBody: 100 });
  assert.equal((await route(post('/api/x', { pad: 'x'.repeat(200) }))).status, 413);
  assert.equal((await nodeRoute(echo)(post('/api/x', '{not json'))).status, 400);
});

test('rate limit: writes are counted per client address, reads are not', async () => {
  ratelimit.reset();
  const route = nodeRoute(echo, { name: 'rl', limit: { max: 2, windowMs: 60_000 } });
  const from = ip => post('/api/x', {}, { 'x-forwarded-for': `${ip}, 10.0.0.1` });
  assert.equal((await route(from('1.1.1.1'))).status, 200);
  assert.equal((await route(from('1.1.1.1'))).status, 200);
  const blocked = await route(from('1.1.1.1'));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  assert.equal((await route(from('2.2.2.2'))).status, 200);                     // someone else is not affected
  assert.equal((await route(new Request(url('/api/x'), { headers: { 'x-forwarded-for': '1.1.1.1' } }))).status, 200);   // a GET is never limited
  ratelimit.reset();
});

test('stripe webhook: the signature is checked against the exact bytes that were sent', async () => {
  new FakeSupabase().install();
  const route = nodeRoute(webhook, { name: 'stripe-webhook', raw: true });
  const raw = JSON.stringify({ id: 'evt_1', type: 'ping', data: { object: {} } });
  const sign = (body, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', 'whsec_t').update(`${t}.${body}`).digest('hex')}`;
  const send = (body, sig) => route(new Request(url('/api/stripe-webhook'), { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': sig }, body }));
  assert.equal((await send(raw, sign(raw))).status, 200);
  assert.equal((await send(raw + ' ', sign(raw))).status, 400);                 // one byte more: rejected
  assert.equal((await send(raw, sign(raw, 1))).status, 400);                    // too old: rejected
});

test('a handler that throws gives a plain 500, never a stack trace', async () => {
  const origError = console.error; console.error = () => {};
  try {
    const r = await nodeRoute(async () => { throw new Error('secret detail'); }, { name: 'boom' })(new Request(url('/api/x')));
    assert.equal(r.status, 500);
    assert.doesNotMatch(await r.text(), /secret detail|at /);
    const silent = await nodeRoute(async () => {}, { name: 'silent' })(new Request(url('/api/x')));
    assert.equal(silent.status, 500);
  } finally { console.error = origError; }
});

test('redirects and empty answers pass through', async () => {
  const r = await nodeRoute(async (req, res) => { res.statusCode = 303; res.setHeader('Location', 'https://aerial.test/grazie'); res.end(); })(new Request(url('/api/x')));
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), 'https://aerial.test/grazie');
  assert.equal(await r.text(), '');
});

test('timedFetch gives up on a request that never answers', async () => {
  const orig = global.fetch;
  global.fetch = (u, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  // AbortSignal.timeout() does not keep the process alive by itself (a real request would): on Node 22 the test
  // runner would see an empty event loop before the 30 ms are over. This timer plays the part of the socket.
  const alive = setTimeout(() => {}, 5000);
  try {
    await assert.rejects(timedFetch('https://slow.test', {}, 30), e => e.name === 'TimeoutError');
  } finally { clearTimeout(alive); global.fetch = orig; }
});
