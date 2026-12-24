// Streamer links: the discount they give, what they earn, and who may see and change what. Against a fake Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase, res } = require('./fake-supabase.js');
const { stripeSays } = require('./stripe-says.js');
const P = require('../lib/pricing.js');

process.env.STRIPE_SECRET_KEY = 'sk_test_x';
const auth = require('../server/api/auth.js');
const account = require('../server/api/account.js');
const admin = require('../server/api/admin.js');
const checkout = require('../server/api/checkout.js');
const link = require('../server/api/link.js');
const streamer = require('../server/api/streamer.js');
const { nodeRoute } = require('../server/adapter.js');

async function call(handler, { method = 'GET', url = '/', body, cookie } = {}) {
  const r = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b = '') { this.body = b; } };
  await handler({ method, url, body, headers: { host: 'aerial.test', ...(cookie ? { cookie } : {}), ...(method !== 'GET' ? { 'x-requested-with': 'aerial' } : {}) } }, r);
  return { status: r.statusCode, json: r.body ? JSON.parse(r.body) : null, headers: r.headers };
}
const DAY = 864e5;
// the cookie of a link: just opened, or answered (yes: remember it for 30 days; no: only this visit)
const visit = (slug, daysAgo = 0) => `aerial_da=${slug}.${Math.floor((Date.now() - daysAgo * DAY) / 1000)}`;
const clicked = (slug, daysAgo) => `${visit(slug, daysAgo)}.1`;
const refused = (slug, daysAgo) => `${visit(slug, daysAgo)}.0`;

function world(opts) {
  const fake = new FakeSupabase(opts).install(), w = { fake, stripe: [] };
  fake.other = async (url, init = {}) => {
    const no = stripeSays(url, init);
    if (no) return res(400, { error: { message: no } });
    if (url.endsWith('/v1/checkout/sessions')) { w.stripe.push(new URLSearchParams(String(init.body))); return res(200, { id: `cs_${w.stripe.length}`, url: 'https://checkout.stripe.com/c/pay/x' }); }
    if (url.endsWith('/v1/refunds')) return res(200, { id: 're_1', status: 'succeeded' });
    return res(404, { error: 'unmocked' });
  };
  w.boss = fake.addUser({ email: 'boss@example.com', role: 'admin', name: 'Boss' });
  w.buyer = fake.addUser({ email: 'player@example.com', name: 'Player' });
  w.ragedUser = fake.addUser({ email: 'raged@example.com', name: 'Raged' });
  w.novaUser = fake.addUser({ email: 'nova@example.com', name: 'Nova' });
  w.raged = fake.addPartner({ slug: 'raged', name: 'Raged', user_id: w.ragedUser, share_pct: 20 });
  w.nova = fake.addPartner({ slug: 'nova', name: 'Nova', user_id: w.novaUser, brought_by: w.raged.id });
  w.as = (id, extra) => [fake.token(id).cookie, extra].filter(Boolean).join('; ');
  w.buy = (cookie, body = {}) => call(checkout, { method: 'POST', cookie, body: { order: { kind: 'coaching', plan: 'five' }, epic: 'Player One', consent: true, method: 'stripe', from: /aerial_da/.test(cookie) ? { how: 'link' } : { name: '' }, ...body } });
  w.last = () => fake.tables.orders.at(-1);
  w.admin = body => call(admin, { method: 'POST', cookie: w.as(w.boss), body });
  w.pay = async (p, cents) => w.admin({ action: 'partner_pay', partner_id: p.id, cents, paid_cents: Object.values(await w.partners()).find(x => x.id === p.id).paid_cents });
  w.partners = async () => Object.fromEntries((await call(admin, { url: '/api/admin?view=partners', cookie: w.as(w.boss) })).json.partners.map(p => [p.slug, p]));
  // an order from a link, already paid for
  w.sale = (partner, o = {}) => fake.addOrder({ user_id: w.buyer, amount_cents: 8075, discount_cents: 425, partner_id: partner.id, partner_pct: partner.share_pct,
    ...(partner.brought_by ? { finder_id: partner.brought_by, finder_pct: partner.finder_pct } : {}), status: 'completed', ...o });
  return w;
}

// ---------- the link itself ----------
test('/r/<slug> remembers the link for the visit and opens the coaching plans, in the language of the address', async () => {
  const w = world();
  const go = (url, cookie) => call(link, { url, cookie });
  const it = await go('/r/raged'), en = await go('/en/r/RAGED?utm=x');
  assert.equal(it.status, 303); assert.equal(it.headers.location, '/#coaching'); assert.equal(en.headers.location, '/en#coaching');
  assert.match(it.headers['set-cookie'], /^aerial_da=raged\.\d{10}; Path=\/; HttpOnly; SameSite=Lax; Secure$/);   // no Max-Age: gone with the browser
  assert.equal((await go('/it/r/raged')).headers.location, '/#coaching');      // the address Next uses inside
  w.fake.tables.partners[1].active = false;
  for (const bad of ['/r/nobody', '/r/nova', '/r/%E0%A4%A', '/r/..%2Fadmin', `/r/${'x'.repeat(60)}`, '/r/a"b', '/r/']) {
    const r = await go(bad);
    assert.equal(r.status, 303, bad); assert.equal(r.headers.location, '/', bad); assert.equal(r.headers['set-cookie'], undefined, bad);
  }
  assert.equal((await call(link, { method: 'POST', url: '/r/raged' })).status, 405);
  // through the real adapter, as the route runs it
  const real = await nodeRoute(link, { name: 'link' })(new Request('https://aerial.test/r/raged'));
  assert.equal(real.status, 303); assert.equal(real.headers.get('location'), '/#coaching'); assert.match(real.headers.get('set-cookie'), /^aerial_da=raged/); assert.equal(real.headers.get('cache-control'), 'no-store');
});

test('without the tables (schema.sql not run again yet) a link is the home page and everything else works', async () => {
  const w = world();
  delete w.fake.tables.partners; delete w.fake.tables.partner_payouts;
  assert.equal((await call(link, { url: '/r/raged' })).headers.location, '/');
  assert.equal((await call(auth, { cookie: w.as(w.buyer, clicked('raged')) })).json.deal, null);
  assert.equal((await call(account, { cookie: w.as(w.buyer) })).status, 200);
  assert.equal((await w.buy(w.as(w.buyer), { from: { name: 'raged' } })).status, 200);
  assert.equal(w.last().amount_cents, 8500);
  assert.equal((await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.boss) })).status, 200);
});

// ---------- "shall we remember it for 30 days?" ----------
const reply = (cookie, remember) => call(auth, { method: 'POST', cookie, body: { action: 'link', remember } });

test('without an answer the discount is there for the visit, a day at most, and never reaches the account', async () => {
  const w = world(), who = w.fake.profile(w.buyer);
  assert.deepEqual((await call(auth, { cookie: visit('raged') })).json.deal, { name: 'Raged', pct: 5, own: false, ask: true });
  assert.equal((await call(auth, { cookie: visit('raged', 1.1) })).json.deal, null);
  assert.equal((await call(auth, { cookie: w.as(w.buyer, visit('raged')) })).json.deal.ask, true);
  assert.equal((await w.buy(w.as(w.buyer, visit('raged')), { shown_cents: 8075 })).status, 200);      // the order has the discount, the streamer the share
  assert.deepEqual([w.last().amount_cents, w.last().partner_id, w.last().source], [8075, w.raged.id, 'link']);
  assert.equal(who.partner_id == null, true);
  await call(auth, { method: 'POST', cookie: visit('nova'), body: { action: 'signup', email: 'new@example.com', password: 'a-long-password', consent: true } });
  assert.equal(w.fake.tables.profiles.find(p => p.email === 'new@example.com').partner_id == null, true);
});

test('yes makes it 30 days from the click and puts it on the account; no keeps it to the visit; neither is asked twice', async () => {
  const w = world(), who = w.fake.profile(w.buyer), set = r => r.headers['set-cookie'];
  const yes = await reply(visit('raged', 0.5), true);
  assert.equal(yes.status, 200);
  const [, at, age] = /^aerial_da=raged\.(\d{10})\.1; Path=\/; HttpOnly; SameSite=Lax; Max-Age=(\d+); Secure$/.exec(set(yes));
  assert.ok(Math.abs(Number(at) - (Date.now() - DAY / 2) / 1000) < 3); assert.ok(Math.abs(Number(age) - 29.5 * 86400) < 3);
  const no = await reply(visit('raged'), false);
  assert.match(set(no), /^aerial_da=raged\.\d{10}\.0; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
  for (const odd of ['yes', 1, undefined, null]) assert.match(set(await reply(visit('raged'), odd)), /\.0;/);      // only a real yes is a yes

  assert.deepEqual((await call(auth, { cookie: refused('raged') })).json.deal, { name: 'Raged', pct: 5, own: false });
  assert.equal((await call(auth, { cookie: refused('raged', 1.1) })).json.deal, null);
  await call(auth, { cookie: w.as(w.buyer, refused('raged')) }); await w.buy(w.as(w.buyer, refused('raged')));
  assert.equal(w.last().amount_cents, 8075); assert.equal(who.partner_id == null, true);
  await call(auth, { cookie: w.as(w.buyer, clicked('raged')) });
  assert.equal(who.partner_id, w.raged.id);
  assert.equal((await call(auth, { cookie: w.as(w.buyer, visit('raged')) })).json.deal.ask, undefined);              // already on the account

  // opening the same link again keeps the answer; another streamer's link is a new question
  const again = (cookie, slug) => call(link, { url: `/r/${slug}`, cookie }).then(set);
  assert.match(await again(clicked('raged', 9), 'raged'), /^aerial_da=raged\.\d{10}\.1; .*Max-Age=(2592000|2591999);/);
  assert.match(await again(refused('raged'), 'raged'), /^aerial_da=raged\.\d{10}\.0; (?!.*Max-Age)/);
  assert.match(await again(clicked('raged'), 'nova'), /^aerial_da=nova\.\d{10}; (?!.*Max-Age)/);
});

test('an answer needs a link, and has to come from our own page', async () => {
  world();
  for (const cookie of [undefined, visit('raged', 2), 'aerial_da=x']) {
    const r = await reply(cookie, true);
    assert.equal(r.status, 409); assert.equal(r.headers['set-cookie'], undefined);
  }
  const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} };
  await auth({ method: 'POST', url: '/', body: { action: 'link', remember: true }, headers: { host: 'aerial.test', cookie: visit('raged') } }, r);
  assert.equal(r.statusCode, 403); assert.equal(r.headers['Set-Cookie'], undefined);
});

// ---------- the first order only ----------
test('the discount, and the streamer\'s share, are for the first order only', async () => {
  const w = world(), link5 = w.as(w.buyer, clicked('raged')), deal = async cookie => (await call(auth, { cookie })).json.deal;
  await w.buy(link5, { shown_cents: 8075 });
  const first = w.last();
  assert.deepEqual([first.amount_cents, first.partner_id], [8075, w.raged.id]);
  assert.equal((await deal(link5)).used, undefined);                                             // not paid yet: they can try again
  first.status = 'canceled'; assert.equal((await deal(link5)).used, undefined);

  for (const status of ['paid', 'assigned', 'active', 'delivered', 'completed']) {
    first.status = status;
    assert.deepEqual(await deal(link5), { name: 'Raged', pct: 5, own: false, used: true }, status);
  }
  assert.deepEqual(await deal(w.as(w.buyer, visit('nova'))), { name: 'Nova', pct: 5, own: false, used: true });   // another streamer's link too, and no question
  assert.equal((await call(auth, { cookie: w.as(w.buyer) })).json.again, true);                  // the form has nothing to ask
  assert.equal((await call(auth, { cookie: w.as(w.novaUser) })).json.again, undefined);
  assert.equal(await deal(w.as(w.buyer, clicked('raged', 2))), null);                            // said on the day of the click, then no more
  assert.equal(w.fake.profile(w.buyer).partner_id, w.raged.id); assert.equal(await deal(w.as(w.buyer)), null);

  const before = w.fake.tables.orders.length, again = await w.buy(link5, { shown_cents: 8075 });
  assert.equal(again.status, 409); assert.match(again.json.error, /non vale più/); assert.equal(w.fake.tables.orders.length, before);
  assert.deepEqual((await call(streamer, { url: '/api/streamer?name=raged', cookie: w.as(w.buyer) })).json.deal, { name: 'Raged', pct: 5, own: false, used: true });
  await w.buy(w.as(w.buyer), { from: { name: 'raged' }, shown_cents: 8500 });    // full price, nobody earns, and the name is there for the admin
  assert.deepEqual([w.last().amount_cents, w.last().partner_id, w.last().source, w.last().source_name], [8500, null, 'streamer', 'raged']);

  first.status = 'refunded';                                                                     // all the money back: as if it had not happened
  assert.equal((await deal(link5)).used, undefined);
  assert.equal((await w.buy(link5, { shown_cents: 8075 })).status, 200); assert.equal(w.last().amount_cents, 8075);
  w.fake.addOrder({ user_id: w.novaUser, status: 'completed' });                                 // somebody else's order changes nothing
  assert.equal((await deal(link5)).used, undefined);
});

// ---------- the discount ----------
test('the page learns the discount, and after a yes the account keeps it for another device', async () => {
  const w = world();
  assert.equal((await call(auth)).json.deal, null);
  assert.deepEqual((await call(auth, { cookie: clicked('raged') })).json.deal, { name: 'Raged', pct: 5, own: false });
  assert.equal((await call(auth, { cookie: clicked('raged', 31) })).json.deal, null);            // too old
  assert.equal((await call(auth, { cookie: 'aerial_da=raged.9999999999' })).json.deal, null);     // from the future
  for (const junk of ['raged', 'raged.12', '../x.1700000000', 'raged.1700000000,id.eq.1', '']) assert.equal((await call(auth, { cookie: `aerial_da=${encodeURIComponent(junk)}` })).json.deal, null, junk);

  await call(auth, { cookie: w.as(w.buyer, clicked('raged')) });
  assert.equal(w.fake.profile(w.buyer).partner_id, w.raged.id);
  assert.equal((await call(auth, { cookie: w.as(w.buyer) })).json.deal.name, 'Raged');            // no cookie here
  w.fake.profile(w.buyer).partner_at = new Date(Date.now() - 31 * DAY).toISOString();
  assert.equal((await call(auth, { cookie: w.as(w.buyer) })).json.deal, null);
});

test('the last link opened wins, whichever side remembers it; a link switched off gives nothing', async () => {
  const w = world(), who = w.fake.profile(w.buyer);
  Object.assign(who, { partner_id: w.nova.id, partner_at: new Date(Date.now() - 2 * DAY).toISOString() });
  assert.equal((await call(auth, { cookie: w.as(w.buyer, clicked('raged', 5)) })).json.deal.name, 'Nova');
  assert.equal(who.partner_id, w.nova.id);
  assert.equal((await call(auth, { cookie: w.as(w.buyer, clicked('raged', 1)) })).json.deal.name, 'Raged');
  assert.equal(who.partner_id, w.raged.id);
  w.raged.active = false;
  assert.equal((await call(auth, { cookie: w.as(w.buyer, clicked('raged')) })).json.deal, null);
});

test('signing up keeps the link even if the email is confirmed on another device', async () => {
  const w = world({ confirmEmails: true });
  const r = await call(auth, { method: 'POST', cookie: clicked('nova'), body: { action: 'signup', email: 'new@example.com', password: 'a-long-password', consent: true } });
  assert.equal(r.json.confirm, true);
  assert.equal(w.fake.tables.profiles.find(p => p.email === 'new@example.com').partner_id, w.nova.id);
});

test('checkout: the discount and the shares are worked out on the server and written on the order', async () => {
  const w = world();
  assert.equal((await w.buy(w.as(w.buyer, clicked('nova')), { shown_cents: 8075 })).status, 200);
  const o = w.last();
  assert.deepEqual([o.amount_cents, o.discount_cents, o.partner_id, o.partner_pct, o.finder_id, o.finder_pct], [8075, 425, w.nova.id, 15, w.raged.id, 5]);
  assert.equal(w.stripe[0].get('line_items[0][price_data][unit_amount]'), '8075');
  // on a boost too, after the discount for six levels or more
  await w.buy(w.as(w.buyer, clicked('raged')), { order: { kind: 'boost', from: 0, to: 12, playlist: '2v2' } });
  assert.equal(w.last().amount_cents, P.off(P.boost({ from: 0, to: 12, playlist: '2v2' }).cents, 5));
  assert.equal(w.last().finder_id, null);
  // changing the percentages later leaves the orders already made as they were
  await w.admin({ action: 'partner_update', partner_id: w.nova.id, name: 'Nova', email: 'nova@example.com', brought_by: w.raged.id, discount_pct: 10, share_pct: 30, finder_pct: 0 });
  assert.equal(w.fake.order(o.id).partner_pct, 15);
  await w.buy(w.as(w.buyer, clicked('nova')));
  assert.deepEqual([w.last().amount_cents, w.last().partner_pct, w.last().finder_id], [7650, 30, null]);
});

test('checkout never charges more than the page showed', async () => {
  const w = world(), before = w.fake.tables.orders.length;
  const late = await w.buy(w.as(w.buyer, clicked('raged', 31)), { shown_cents: 8075 });        // the discount ran out while the form was open
  assert.equal(late.status, 409); assert.match(late.json.error, /non vale più/);
  w.raged.discount_pct = 3;                                                                     // or the admin made it smaller
  const less = await w.buy(w.as(w.buyer, clicked('raged')), { shown_cents: 8075 });
  assert.equal(less.status, 409); assert.match(less.json.error, /prezzo è cambiato/);
  w.raged.discount_pct = 5;
  assert.equal(w.fake.tables.orders.length, before); assert.equal(w.stripe.length, 0);
  assert.equal((await w.buy(w.as(w.buyer, clicked('raged')), { shown_cents: 8500 })).status, 200);   // less is fine
  assert.equal(w.last().amount_cents, 8075);
});

test('nobody earns, or saves, on their own orders', async () => {
  const w = world();
  assert.deepEqual((await call(auth, { cookie: w.as(w.novaUser, clicked('nova')) })).json.deal, { name: 'Nova', pct: 5, own: true });
  assert.equal(w.fake.profile(w.novaUser).partner_id, null);
  assert.equal((await w.buy(w.as(w.novaUser, clicked('nova')))).status, 409);
  await w.buy(w.as(w.novaUser), { from: { name: 'Nova' } });                  // nor by typing their own name
  assert.deepEqual([w.last().amount_cents, w.last().partner_id], [8500, null]);
  await w.buy(w.as(w.ragedUser, clicked('nova')));                                               // Raged brought Nova in
  assert.deepEqual([w.last().amount_cents, w.last().partner_id, w.last().finder_id], [8075, w.nova.id, null]);
  // opening your own link does not lose somebody else's
  Object.assign(w.fake.profile(w.novaUser), { partner_id: w.raged.id, partner_at: new Date(Date.now() - DAY).toISOString() });
  assert.equal((await call(auth, { cookie: w.as(w.novaUser, clicked('nova')) })).json.deal.name, 'Raged');
});

test('a database that does not answer stops the order instead of dropping the discount in silence', async () => {
  const w = world(), real = w.fake.rest.bind(w.fake);
  w.fake.rest = async (u, init) => (u.pathname.endsWith('/partners') ? res(500, { message: 'down' }) : real(u, init));
  assert.equal((await w.buy(w.as(w.buyer, clicked('raged')))).status, 503);
  assert.equal(w.stripe.length, 0);
  assert.equal((await call(auth, { cookie: w.as(w.buyer, clicked('raged')) })).json.user.email, 'player@example.com');   // signing in still works
});

// ---------- who sent the customer ----------
test('without a link nobody has to say who sent them: the order goes through at full price', async () => {
  const w = world();
  for (const from of [undefined, null, 'x', {}, { name: '' }, { name: '   ' }, { name: { a: 1 } }, { how: 'friend' }, { how: 'constructor' }]) {   // the last ones: tabs from before
    assert.equal((await w.buy(w.as(w.buyer), { from, shown_cents: 8500 })).status, 200, JSON.stringify(from));
    assert.deepEqual([w.last().amount_cents, w.last().partner_id], [8500, null]); w.fake.limits.clear();
  }
  await w.buy(w.as(w.buyer), { from: { name: '' } });
  assert.equal(w.last().source == null && w.last().source_name == null, true);
});

test('whoever comes from a link cannot take the streamer off, or put another one in their place', async () => {
  const w = world(), before = w.fake.tables.orders.length;
  for (const cookie of [visit('nova'), refused('nova'), clicked('nova')]) for (const from of [undefined, {}, { name: 'raged' }, { how: 'friend' }]) {
    const r = await w.buy(w.as(w.buyer, cookie), { from });
    assert.equal(r.status, 409); assert.match(r.json.error, /link di uno streamer: ricarica/); w.fake.limits.clear();
  }
  assert.equal(w.fake.tables.orders.length, before);
  await w.buy(w.as(w.buyer, visit('nova')), { from: { how: 'link', name: 'raged' } });           // the link, whatever else is sent along
  assert.deepEqual([w.last().partner_id, w.last().source, w.last().source_name], [w.nova.id, 'link', null]);
  // …only by opening another streamer's link: the last one counts
  const cookie = (await call(link, { url: '/r/raged', cookie: clicked('nova') })).headers['set-cookie'].split(';')[0];
  await w.buy(w.as(w.buyer, cookie), { from: { how: 'link' } });
  assert.equal(w.last().partner_id, w.raged.id);
});

test('a streamer named by hand counts as their link, however it is written, for that order alone', async () => {
  const w = world();
  for (const name of ['Raged', '  rAgEd ', '@raged', 'Räged', 'https://aerialrl.vercel.app/r/raged?x=1', 'aerialrl.vercel.app/en/r/raged/']) {
    await w.buy(w.as(w.buyer), { from: { name }, shown_cents: 8075 });
    assert.deepEqual([w.last().amount_cents, w.last().partner_id, w.last().source], [8075, w.raged.id, 'streamer'], name);
    w.fake.limits.clear();
  }
  await w.buy(w.as(w.buyer), { from: { name: 'nova' } });
  assert.deepEqual([w.last().partner_id, w.last().finder_id, w.last().source], [w.nova.id, w.raged.id, 'streamer']);
  assert.equal(w.fake.profile(w.buyer).partner_id == null, true);                                // nothing is kept on the account
});

test('a name we do not know never stops the order: full price, and the admin sees what was typed', async () => {
  const w = world();
  w.nova.active = false;
  for (const name of ['ragedd', 'non ricordo', 'nova', '%', 'x'.repeat(500), 'a,b)(', "'; drop table orders; --"]) {
    assert.equal((await w.buy(w.as(w.buyer), { from: { name } })).status, 200, name);
    assert.deepEqual([w.last().amount_cents, w.last().partner_id, w.last().source_name], [8500, null, name.slice(0, 60)], name);
  }
  const [o] = (await call(admin, { url: '/api/admin?view=orders&q=ragedd', cookie: w.as(w.boss) })).json.orders;
  assert.deepEqual([o.source, o.source_name, o.link], ['streamer', 'ragedd', null]);
});

test('two streamers with the same name: only the address tells them apart', async () => {
  const w = world();
  const a = w.fake.addPartner({ slug: 'max_rl', name: 'Max' }); w.fake.addPartner({ slug: 'max2', name: 'MAX' });
  await w.buy(w.as(w.buyer), { from: { name: 'max' } });
  assert.deepEqual([w.last().partner_id, w.last().source_name], [null, 'max']);
  await w.buy(w.as(w.buyer), { from: { name: 'max_rl' } });
  assert.equal(w.last().partner_id, a.id);
});

test('the form can ask whether a name is known, signed in only, and never gets a list', async () => {
  const w = world(), ask = (name, cookie = w.as(w.buyer)) => call(streamer, { url: `/api/streamer?name=${encodeURIComponent(name)}`, cookie });
  assert.deepEqual((await ask('RAGED')).json, { deal: { name: 'Raged', pct: 5, own: false } });
  assert.deepEqual((await ask('raged', w.as(w.ragedUser))).json.deal.own, true);
  for (const name of ['', 'r', 'rag', '*', 'raged,nova', '%25']) assert.deepEqual((await ask(name)).json, { deal: null }, name);
  assert.equal((await ask('raged', '')).status, 401);
  assert.equal((await call(streamer, { method: 'POST', cookie: w.as(w.buyer), body: {} })).status, 405);
});

test('the admin can give an order without a discount to a streamer, change it and take it back; never one from a link', async () => {
  const w = world(), attach = (o, p) => w.admin({ action: 'attach', order_id: o.id, partner_id: p });
  const o = w.fake.addOrder({ user_id: w.buyer, amount_cents: 8500, status: 'completed', source: 'streamer', source_name: 'novva' });
  assert.equal((await attach(o, w.nova.id)).status, 200);
  assert.deepEqual([o.partner_id, o.partner_pct, o.finder_id, o.finder_pct, o.discount_cents, o.amount_cents], [w.nova.id, 15, w.raged.id, 5, 0, 8500]);
  assert.equal((await w.partners()).nova.earned_cents, P.shareOf({ amount_cents: 8500 }, 15));
  assert.equal((await attach(o, w.raged.id)).status, 200);
  assert.deepEqual([o.partner_id, o.finder_id, o.finder_pct], [w.raged.id, null, null]);
  assert.equal((await attach(o, null)).status, 200);
  assert.deepEqual([o.partner_id, o.partner_pct], [null, null]);
  assert.deepEqual(w.fake.events(o.id), ['attached', 'attached', 'attached']);

  assert.equal((await attach(w.sale(w.nova), w.raged.id)).status, 409);                          // came from a link
  assert.equal((await attach(w.fake.addOrder({ user_id: w.buyer, status: 'pending' }), w.raged.id)).status, 409);
  assert.equal((await attach(w.fake.addOrder({ user_id: w.ragedUser }), w.raged.id)).status, 400); // their own order
  assert.equal((await attach(o, 'x')).status, 400); assert.equal((await attach({ id: 'x' }, null)).status, 400);
  assert.equal((await call(admin, { method: 'POST', cookie: w.as(w.ragedUser), body: { action: 'attach', order_id: o.id, partner_id: w.raged.id } })).status, 403);
});

test('on a database without the new columns the order is still taken, with the name in its history', async () => {
  const w = world(); w.fake.noSource = true;
  assert.equal((await w.buy(w.as(w.buyer), { from: { name: 'Raged TV' } })).status, 200);
  assert.equal('source' in w.last(), false);
  assert.equal(w.fake.tables.order_events.at(-1).data.source_name, 'Raged TV');
});

// ---------- the money ----------
test('shares: what is left after the refunds and the payment fee', () => {
  assert.equal(P.shareOf({ amount_cents: 8075 }, 20), 1586);
  assert.equal(P.shareOf({ amount_cents: 8075 }, 15), 1189);
  assert.equal(P.shareOf({ amount_cents: 8075 }, 5), 396);
  assert.equal(P.shareOf({ amount_cents: 8075, refunded_cents: 4000 }, 20), 786);
  assert.equal(P.shareOf({ amount_cents: 8075, refunded_cents: 8075 }, 20), 0);
  assert.equal(P.off(100, 5), 95); assert.equal(P.off(50, 5), 50); assert.equal(P.off(12000, 5), 11400);
  assert.equal(P.off(11000, 5), 10400); assert.equal(P.off(10500, 5), 9975);                      // whole euros from 100 up, never less than promised
});

test('earned, on the way, paid: worked out from the orders, so a refund corrects them by itself', async () => {
  const w = world();
  const first = w.sale(w.nova); w.sale(w.nova, { status: 'active' }); w.sale(w.raged); w.sale(w.raged, { status: 'pending', paid_at: null }); w.sale(w.nova, { status: 'refunded', refunded_cents: 8075 });
  let p = await w.partners();
  assert.deepEqual([p.nova.orders, p.nova.earned_cents, p.nova.coming_cents, p.nova.due_cents], [2, 1189, 1189, 1189]);
  assert.deepEqual([p.raged.orders, p.raged.earned_cents, p.raged.coming_cents], [1, 1586 + 396, 396]);   // his own link, and what Nova brings him

  for (const cents of [1190, 0, -5, 1.5, '100', null]) assert.equal((await w.pay(w.nova, cents)).status, 400, String(cents));   // 1190: more than what is due
  assert.equal((await w.pay(w.nova, 1189)).status, 200);
  assert.equal((await w.pay(w.nova, 1189)).status, 400);                                          // a second click
  p = await w.partners();
  assert.deepEqual([p.nova.paid_cents, p.nova.due_cents], [1189, 0]);

  // the customer is refunded after the streamer was paid: it is taken off the next payment
  assert.equal((await w.admin({ action: 'refund', order_id: first.id, amount_cents: 8075 })).status, 200);
  p = await w.partners();
  assert.equal(p.nova.due_cents, -1189);
  w.sale(w.nova); w.sale(w.nova);
  assert.equal((await w.partners()).nova.due_cents, 1189);
});

test('two payments noted at the same moment count once; a mistake can be taken back once', async () => {
  const w = world(); w.sale(w.nova); w.sale(w.nova);
  const pay = () => w.admin({ action: 'partner_pay', partner_id: w.nova.id, cents: 1189, paid_cents: 0 });
  assert.deepEqual((await Promise.all([pay(), pay()])).map(r => r.status).sort(), [200, 409]);
  const [x] = (await w.partners()).nova.payouts;
  assert.equal(x.cents, 1189);
  assert.equal((await w.admin({ action: 'partner_unpay', payout_id: x.id })).status, 200);
  assert.equal((await w.admin({ action: 'partner_unpay', payout_id: x.id })).status, 409);
  const p = (await w.partners()).nova;
  assert.deepEqual([p.paid_cents, p.due_cents, p.payouts.length, p.payouts[0].undone], [0, 2378, 1, true]);
  assert.equal(w.fake.tables.partner_payouts.length, 2);                                          // nothing is ever deleted
  assert.equal((await w.admin({ action: 'partner_unpay', payout_id: w.fake.tables.partner_payouts[1].id })).status, 404);
  assert.equal((await w.admin({ action: 'partner_unpay', payout_id: 'x' })).status, 400);
});

test('a payment sent again because the first answer got lost is not noted twice', async () => {
  const w = world(); w.sale(w.nova); w.sale(w.nova);
  const part = { action: 'partner_pay', partner_id: w.nova.id, cents: 1000, paid_cents: 0 };
  assert.equal((await w.admin(part)).status, 200);
  assert.equal((await w.admin(part)).status, 409);
  assert.equal((await w.partners()).nova.paid_cents, 1000);
  assert.equal((await w.admin({ ...part, paid_cents: 1000 })).status, 200);                        // a second payment on purpose
  w.fake.tables.partner_payouts.shift();                                                          // a row removed by hand in the SQL Editor
  assert.equal((await w.pay(w.nova, 5)).status, 200);
});

test('nobody earns on their own orders, not even when their account is tied to the link afterwards', async () => {
  const w = world(); w.sale(w.nova, { user_id: w.novaUser }); w.sale(w.nova, { user_id: w.ragedUser }); w.sale(w.raged);
  w.nova.user_id = null;
  assert.equal((await w.partners()).nova.earned_cents, 2 * 1189);
  w.nova.user_id = w.novaUser;
  const p = await w.partners();
  assert.equal(p.nova.earned_cents, 1189);
  assert.equal(p.raged.earned_cents, 1586 + 396);                                                 // his own order through Nova gives him nothing
  assert.equal((await call(account, { cookie: w.as(w.novaUser) })).json.link.recent.length, 1);
});

test('whoever brought a streamer in keeps earning from them with their own link off, and can be taken out', async () => {
  const w = world(); w.raged.active = false;
  await w.buy(w.as(w.buyer, clicked('nova')));
  assert.equal(w.last().finder_id, w.raged.id);
  w.nova.brought_by = null;
  await w.buy(w.as(w.buyer, clicked('nova')));
  assert.equal(w.last().finder_id, null);
  w.fake.tables.orders.forEach(o => Object.assign(o, { status: 'completed', paid_at: o.created_at }));
  const { recent, team } = (await call(account, { cookie: w.as(w.ragedUser) })).json.link;
  assert.deepEqual([recent.map(r => r.via), team], [['Nova'], []]);                               // the old order still says whose link it was
});

test('after 30 days the link is taken off the account', async () => {
  const w = world(), old = w.fake.profile(w.buyer), recent = w.fake.profile(w.novaUser);
  Object.assign(old, { partner_id: w.raged.id, partner_at: new Date(Date.now() - 31 * DAY).toISOString() });
  Object.assign(recent, { partner_id: w.raged.id, partner_at: new Date(Date.now() - 29 * DAY).toISOString() });
  await call(admin, { url: '/api/admin?view=orders', cookie: w.as(w.boss) });
  assert.deepEqual([old.partner_id, old.partner_at, recent.partner_id], [null, null, w.raged.id]);
});

test('totals read every order, not just the first thousand', async () => {
  const w = world();
  for (let i = 0; i < 1003; i++) w.sale(w.raged);
  assert.equal((await w.partners()).raged.earned_cents, 1003 * 1586);
});

// ---------- who sees what ----------
test('a streamer sees their link and what it earned, and nothing about the customers', async () => {
  const w = world(); w.sale(w.nova, { title: 'Coaching: cinque sessioni', epic: 'SecretEpic' }); w.sale(w.raged, { status: 'active' }); w.sale(w.nova, { status: 'refunded', refunded_cents: 8075 });
  const { json } = await call(account, { cookie: w.as(w.ragedUser) });
  assert.equal(json.link.slug, 'raged'); assert.equal(json.link.earned_cents, 396); assert.equal(json.link.coming_cents, 1586);
  assert.deepEqual(json.link.team, [{ name: 'Nova', pct: 5 }]);
  assert.deepEqual(json.link.recent.map(r => [r.state, r.cents, r.via]), [['refunded', 0, 'Nova'], ['coming', 1586, null], ['completed', 396, 'Nova']]);
  const text = JSON.stringify(json.link);
  for (const secret of ['player@example.com', 'SecretEpic', w.buyer, 'Player', w.novaUser, 'pi_test']) assert.ok(!text.includes(secret), secret);
  assert.equal((await call(account, { cookie: w.as(w.buyer) })).json.link, undefined);
});

test('the customer and the admin see the discount on the order; the booster does not', async () => {
  const w = world(), ace = w.fake.addUser({ email: 'ace@example.com', role: 'booster', name: 'Ace' });
  w.sale(w.nova, { status: 'active', booster_id: ace });
  assert.equal((await call(account, { cookie: w.as(w.buyer) })).json.orders[0].discount_cents, 425);
  const [o] = (await call(admin, { url: '/api/admin?view=orders&q=nova', cookie: w.as(w.boss) })).json.orders;
  assert.equal(o.link, 'Nova'); assert.equal(o.discount_cents, 425);
  const [work] = (await call(account, { cookie: w.as(ace) })).json.assigned;
  for (const k of ['discount_cents', 'amount_cents', 'link', 'partner_id']) assert.ok(!(k in work), k);
});

test('only an admin manages links, and what they type is checked', async () => {
  const w = world();
  const good = { action: 'partner_create', slug: 'Zed_1', name: 'Zed', email: '', brought_by: w.raged.id, discount_pct: 5, share_pct: 15, finder_pct: 5 };
  for (const id of [w.buyer, w.novaUser]) {
    assert.equal((await call(admin, { method: 'POST', cookie: w.as(id), body: good })).status, 403);
    assert.equal((await call(admin, { url: '/api/admin?view=partners', cookie: w.as(id) })).status, 403);
  }
  const bad = [[{ slug: 'a' }, 400], [{ slug: 'è-bello' }, 400], [{ slug: '../x' }, 400], [{ slug: 'raged' }, 409], [{ name: '<b>' }, 400], [{ email: 'ghost@example.com' }, 404], [{ email: 'nova@example.com' }, 409],
    [{ discount_pct: 0 }, 400], [{ discount_pct: 31 }, 400], [{ share_pct: 51 }, 400], [{ share_pct: '15' }, 400], [{ finder_pct: 21 }, 400], [{ finder_pct: 1.5 }, 400], [{ brought_by: 'x' }, 400]];
  for (const [change, status] of bad) assert.equal((await w.admin({ ...good, ...change })).status, status, JSON.stringify(change));
  assert.equal((await w.admin(good)).status, 200);
  const zed = w.fake.tables.partners.at(-1);
  assert.deepEqual([zed.slug, zed.brought_by, zed.user_id], ['zed_1', w.raged.id, null]);
  assert.equal((await w.admin({ ...good, action: 'partner_update', partner_id: zed.id, brought_by: zed.id })).status, 400);
  assert.equal((await w.admin({ ...good, action: 'partner_update', partner_id: zed.id, slug: 'other', email: 'PLAYER@example.com' })).status, 200);
  assert.deepEqual([zed.slug, zed.user_id], ['zed_1', w.buyer]);                                  // the address never changes
  assert.equal((await w.admin({ action: 'partner_active', partner_id: zed.id, active: false })).status, 200);
  assert.equal(zed.active, false);
  assert.deepEqual(w.fake.tables.audit_log.map(a => a.action), ['partner_create', 'partner_update', 'partner_active']);
});
