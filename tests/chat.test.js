// The chat inside an order: who can open it, what can be written, what each side sees, unread counts, notifications.
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase, res } = require('./fake-supabase.js');

process.env.ORDER_WEBHOOK_URL = 'https://discord.test/hook';
process.env.SITE_URL = 'https://aerial.test';

const chat = require('../server/api/chat.js');
const account = require('../server/api/account.js');
const admin = require('../server/api/admin.js');
const C = require('../server/api/_lib/chat.js');
const db = require('../server/api/_lib/db.js');
const memory = require('../server/ratelimit.js');

async function call(handler, { method = 'GET', url = '/', body, cookie, csrf = true } = {}) {
  const r = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
  const headers = { host: 'aerial.test', ...(cookie ? { cookie } : {}), ...(csrf && method !== 'GET' ? { 'x-requested-with': 'aerial' } : {}) };
  await handler({ method, url, headers, body }, r);
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, headers: r.headers };
}

// customer ↔ booster on one assigned order, plus people who have nothing to do with it
function world(order = {}) {
  memory.reset();
  const fake = new FakeSupabase().install();
  const w = { fake, discord: [] };
  fake.other = async (url, init = {}) => { w.discord.push(JSON.parse(init.body).content); return res(204, null); };
  w.admin = fake.addUser({ email: 'boss@example.com', role: 'admin', name: 'Boss' });
  w.booster = fake.addUser({ email: 'ace@example.com', role: 'booster', name: 'Ace' });
  w.other = fake.addUser({ email: 'zen@example.com', role: 'booster', name: 'Zen' });
  w.customer = fake.addUser({ email: 'mario.rossi@example.com', name: 'mario.rossi' });   // the default name: half of the email
  w.stranger = fake.addUser({ email: 'nosy@example.com', name: 'Nosy' });
  w.order = fake.addOrder({ user_id: w.customer, booster_id: w.booster, status: 'assigned', epic: 'MarioRL', ...order });
  w.read = (who, after) => call(chat, { url: `/api/chat?order_id=${w.order.id}${after === undefined ? '' : `&after=${after}`}`, cookie: fake.token(who).cookie });
  w.say = (who, body, extra) => call(chat, { method: 'POST', body: { order_id: w.order.id, body }, cookie: fake.token(who).cookie, ...extra });
  w.mine = async who => (await call(account, { cookie: fake.token(who).cookie })).json;
  return w;
}
const quiet = async fn => { const spy = console.error, seen = []; console.error = (...a) => seen.push(a.join(' ')); try { await fn(); } finally { console.error = spy; } return seen; };

// ---------------- who may use it ----------------
test('customer, booster and admin talk in the same chat, and each sees who wrote what', async () => {
  const w = world();
  assert.equal((await w.say(w.customer, 'Ciao, gioco la sera')).status, 200);
  const sent = await w.say(w.booster, '  Perfetto,\r\nstasera alle 21  ');
  assert.equal(sent.status, 200);
  assert.deepEqual({ ...sent.json.message, at: 0 }, { id: 2, body: 'Perfetto,\nstasera alle 21', at: 0, mine: true, from: 'booster', name: 'Ace' });
  assert.equal((await w.say(w.admin, 'Per qualsiasi cosa scrivete qui')).json.message.from, 'admin');

  const c = (await w.read(w.customer)).json;
  assert.equal(c.side, 'customer'); assert.equal(c.booster, 'Ace'); assert.equal(c.can_write, true);
  assert.deepEqual(c.messages.map(m => [m.from, m.name, m.mine]), [['customer', 'mario.rossi', true], ['booster', 'Ace', false], ['admin', 'Aerial', false]]);
  assert.ok(c.messages.every(m => m.id && m.at));
  const b = (await w.read(w.booster)).json;
  assert.equal(b.side, 'booster'); assert.deepEqual(b.messages.map(m => m.mine), [false, true, false]);
  assert.equal((await w.read(w.admin)).json.side, 'admin');
});

test('nobody else can read or write: a stranger, another booster and a made-up order all get the same 404', async () => {
  const w = world();
  await w.say(w.customer, 'solo per noi');
  for (const who of [w.stranger, w.other]) {
    for (const r of [await w.read(who), await w.say(who, 'ciao')]) {
      assert.equal(r.status, 404); assert.deepEqual(r.json, { error: 'Ordine non trovato.' });
    }
  }
  const cookie = w.fake.token(w.customer).cookie;
  for (const id of ['11111111-1111-4111-8111-111111111111', 'x', '', `${w.order.id}&status=eq.active`]) {
    assert.equal((await call(chat, { url: `/api/chat?order_id=${encodeURIComponent(id)}`, cookie })).status, 404);
  }
  assert.equal((await call(chat, { method: 'POST', body: { order_id: { a: 1 }, body: 'x' }, cookie })).status, 404);
  assert.equal(w.fake.tables.order_messages.length, 1);
});

test('not signed in: 401; suspended: 403; wrong method: 405; without the CSRF header: 403', async () => {
  const w = world();
  assert.equal((await call(chat, { url: `/api/chat?order_id=${w.order.id}` })).status, 401);
  assert.equal((await w.say(w.customer, 'ciao', { csrf: false })).status, 403);
  assert.equal((await call(chat, { method: 'DELETE', cookie: w.fake.token(w.customer).cookie })).status, 405);
  w.fake.profile(w.booster).banned = true;
  assert.equal((await w.read(w.booster)).status, 403);
  assert.equal((await w.say(w.booster, 'ciao')).status, 403);
  assert.equal(w.fake.tables.order_messages.length, 0);
});

test('a booster who is replaced loses the chat, and the new one finds the history', async () => {
  const w = world();
  await w.say(w.booster, 'Inizio adesso');
  w.order.booster_id = w.other;
  assert.equal((await w.read(w.booster)).status, 404);
  assert.equal((await w.say(w.booster, 'ancora io')).status, 404);
  const now = (await w.read(w.other)).json;
  assert.equal(now.side, 'booster'); assert.equal(now.booster, 'Zen');
  assert.deepEqual(now.messages.map(m => [m.name, m.from, m.mine]), [['Ace', 'booster', false]]);
});

test('the booster never sees the customer’s account name or email, only the Epic name', async () => {
  const w = world();
  await w.say(w.customer, 'ciao');
  const r = await w.read(w.booster);
  assert.equal(r.json.messages[0].name, 'MarioRL');
  assert.ok(!/mario\.rossi|example\.com/.test(JSON.stringify(r.json)));
});

test('an admin who is also the booster of the order writes as the booster', async () => {
  const w = world();
  w.order.booster_id = w.admin;
  assert.equal((await w.say(w.admin, 'ci penso io')).json.message.from, 'booster');
  assert.deepEqual((await w.read(w.customer)).json.messages.map(m => [m.from, m.name]), [['booster', 'Boss']]);
});

// ---------------- when it is open ----------------
test('open while the order is alive; closed before payment, after a refund or a cancellation, but still readable', async () => {
  const w = world();
  for (const [status, open] of [['pending', false], ['paid', true], ['assigned', true], ['active', true], ['delivered', true], ['refunded', false], ['canceled', false]]) {
    w.order.status = status;
    const r = await w.read(w.customer);
    assert.equal(r.status, 200, status); assert.equal(r.json.can_write, open, status);
    assert.equal((await w.say(w.customer, `in ${status}`)).status, open ? 200 : 409, status);
  }
  assert.equal((await w.read(w.customer)).json.messages.length, 4);
});

test('a completed order can be discussed for 14 days', async () => {
  const days = n => new Date(Date.now() - n * 864e5).toISOString();
  const w = world({ status: 'completed', completed_at: days(13) });
  assert.equal((await w.say(w.customer, 'grazie!')).status, 200);
  w.order.completed_at = days(15);
  assert.equal((await w.read(w.customer)).json.can_write, false);
  assert.equal((await w.say(w.customer, 'ancora una cosa')).status, 409);
});

// ---------------- what can be written ----------------
test('messages: not empty, at most 1000 characters, plain text without hidden characters', async () => {
  const w = world();
  for (const bad of ['', '   \n ', undefined, null, 42, { a: 1 }, ['x'], '\u200b\u0000']) assert.equal((await w.say(w.customer, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await w.say(w.customer, 'x'.repeat(1001))).status, 400);
  assert.equal((await w.say(w.customer, 'x'.repeat(1000))).status, 200);
  const odd = await w.say(w.customer, 'a\u0000b\u202ec\n\n\n\n\nd <b>e</b> \ud83d');
  assert.equal(odd.json.message.body, 'a b c\n\nd <b>e</b> \ufffd');
  for (const body of [null, 'x', 7]) assert.equal((await call(chat, { method: 'POST', body, cookie: w.fake.token(w.customer).cookie })).status, 400);
});

test('passwords are refused, sentences about passwords are not', async () => {
  for (const s of ['password: abc123', 'Password:Segreto', 'la pass è Abc-123', 'pwd=hunter22', 'ecco la password abc123xyz', 'la mia password e’ Mario2008!', 'PSW : gatto99',
    'my password is hunter2!', 'email mario@x.it\npassword: rocket99', 'pass: c0ntr0']) assert.ok(C.looksSecret(s), s);
  for (const s of ['la pass e\' lunga', 'passo il pomeriggio', 'la password è cambiata, tutto ok', 'la password è arrivata?', 'ho cambiato la password ieri', 'non ti do la password',
    'passo alle 21:30', 'sono passato a Platino2', 'Rocket Pass 2026season', 'il rocket pass è finito', 'mi passi la palla? 3v3 stasera', 'la password è nell\'email', 'compass: north12', 'forgot my password again', 'ci vediamo dopo le 20']) assert.ok(!C.looksSecret(s), s);
  const w = world();
  const r = await w.say(w.customer, 'la password è gatto99');
  assert.equal(r.status, 400); assert.match(r.json.error, /password/);
  assert.equal(w.fake.tables.order_messages.length, 0); assert.equal(w.discord.length, 0);
});

test('20 messages a minute per person, then a pause; the other side can still write', async () => {
  const w = world();
  for (let i = 0; i < 20; i++) assert.equal((await w.say(w.customer, `m${i}`)).status, 200);
  const r = await w.say(w.customer, 'ancora');
  assert.equal(r.status, 429); assert.ok(Number(r.headers['retry-after']) >= 1);
  assert.equal((await w.say(w.booster, 'calma!')).status, 200);
});

// ---------------- asking for news, unread counts ----------------
test('`after` returns only newer messages, oldest first; nonsense counts as none', async () => {
  const w = world();
  for (const t of ['uno', 'due', 'tre']) await w.say(w.booster, t);
  assert.deepEqual((await w.read(w.customer, 1)).json.messages.map(m => m.body), ['due', 'tre']);
  assert.deepEqual((await w.read(w.customer, 3)).json.messages, []);
  for (const odd of ['-1', 'abc', '1;drop', '']) assert.equal((await w.read(w.customer, odd)).json.messages.length, 3, odd);
});

test('a long chat opens on its latest 200 messages', async () => {
  const w = world();
  for (let i = 1; i <= 230; i++) w.fake.addMessage(w.order.id, w.booster, `m${i}`);
  const m = (await w.read(w.customer)).json.messages;
  assert.equal(m.length, 200); assert.equal(m[0].body, 'm31'); assert.equal(m[199].body, 'm230');
});

test('unread: counts what others wrote since the last visit, per person; reading and answering clear it', async () => {
  const w = world();
  await w.say(w.booster, 'uno'); await w.say(w.booster, 'due');
  const of = async who => { const d = await w.mine(who); return [...d.orders, ...(d.assigned || [])].map(o => [o.chat, o.unread, o.kind]); };
  assert.deepEqual(await of(w.customer), [[true, 2, 'boost']]);
  assert.deepEqual(await of(w.booster), [[true, 0, 'boost']]);
  await w.read(w.customer);
  assert.deepEqual(await of(w.customer), [[true, 0, 'boost']]);
  await w.say(w.booster, 'tre');
  assert.deepEqual(await of(w.customer), [[true, 1, 'boost']]);
  await w.say(w.customer, 'letto, rispondo');                 // answering marks everything as read too
  assert.deepEqual(await of(w.customer), [[true, 0, 'boost']]);
  assert.deepEqual(await of(w.booster), [[true, 1, 'boost']]);
  assert.equal(w.fake.tables.order_reads.length, 2);         // one row per person, updated in place
  const panel = await call(admin, { url: '/api/admin?view=orders', cookie: w.fake.token(w.admin).cookie });
  assert.deepEqual(panel.json.orders.map(o => [o.chat, o.unread, o.kind]), [[true, 4, 'boost']]);
});

test('unread asks for many orders in pieces', async () => {
  const w = world();
  const ids = Array.from({ length: 130 }, () => { const o = w.fake.addOrder({ user_id: w.customer }); w.fake.addMessage(o.id, w.booster, 'x'); return o.id; });
  const n = await C.unread(w.fake.profile(w.customer), ids);
  assert.equal(Object.keys(n).length, 130); assert.ok(Object.values(n).every(v => v === 1));
});

test('an order still waiting for payment has no chat to open', async () => {
  const w = world({ status: 'pending' });
  assert.deepEqual((await w.mine(w.customer)).orders.map(o => o.chat), [false]);
});

// ---------------- when things are missing or broken ----------------
test('before the chat tables exist the pages work and hide the chat; the chat itself answers 503', async () => {
  const w = world();
  delete w.fake.tables.order_messages; delete w.fake.tables.order_reads;
  const logged = await quiet(async () => {
    const c = await w.mine(w.customer);
    assert.deepEqual(c.orders.map(o => [o.chat, o.unread]), [[false, 0]]);
    assert.equal((await w.mine(w.booster)).assigned[0].chat, false);
    assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.fake.token(w.admin).cookie })).status, 200);
  });
  assert.deepEqual(logged, []);   // a missing table is expected, not an error to log on every page
  await quiet(async () => { assert.equal((await w.read(w.customer)).status, 503); assert.equal((await w.say(w.customer, 'ciao')).status, 503); });
});

test('if the read mark cannot be saved, reading and writing still work', async () => {
  const w = world();
  delete w.fake.tables.order_reads;
  await quiet(async () => { assert.equal((await w.say(w.customer, 'ciao')).status, 200); assert.equal((await w.read(w.booster)).status, 200); });
});

test('upsert overwrites the row with the same keys', async () => {
  const w = world(), key = { order_id: w.order.id, user_id: w.customer };
  await db.upsert('order_reads', ['order_id', 'user_id'], { ...key, last_id: 3 });
  await db.upsert('order_reads', ['order_id', 'user_id'], { ...key, last_id: 9 });
  assert.deepEqual(w.fake.tables.order_reads, [{ ...key, last_id: 9 }]);
});

// ---------------- notifications ----------------
test('the team is told once when a customer starts writing, without the text; not for boosters or admins', async () => {
  const w = world();
  await w.say(w.customer, 'una cosa privata'); await w.say(w.customer, 'e un’altra');
  assert.equal(w.discord.length, 1);
  assert.match(w.discord[0], /ordine #1 da MarioRL → https:\/\/aerial\.test\/admin/);
  assert.ok(!/privata|mario\.rossi/.test(w.discord[0]));
  await w.say(w.booster, 'dimmi'); await w.say(w.admin, 'eccomi');
  assert.equal(w.discord.length, 1);
  await w.say(w.customer, 'grazie');                                   // answers someone: worth a new one
  assert.equal(w.discord.length, 2);
  w.fake.tables.order_messages.at(-1).created_at = new Date(Date.now() - 11 * 60e3).toISOString();
  await w.say(w.customer, 'sei lì?');                                  // silent for more than ten minutes
  assert.equal(w.discord.length, 3);
});
