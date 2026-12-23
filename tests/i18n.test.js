// Every text a visitor can read must exist in English too. The code is searched for the ways a text is marked
// (t('…'), t.rich('…'), msg('…')) and the server for the messages it answers with.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../lib/pricing.js');
const EN = require('../lib/messages/en.json');
const { buildOrder } = require('../server/api/_lib/order.js');

const root = path.join(__dirname, '..');
const files = (dir, out = []) => {
  for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const p = `${dir}/${f.name}`;
    if (f.isDirectory()) files(p, out); else if (p.endsWith('.js')) out.push(p);
  }
  return out;
};
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const all = (s, re) => [...s.matchAll(re)].map(m => m[1].replace(/\\'/g, "'"));

function usedInPages() {
  const used = new Map();
  for (const p of [...files('app'), ...files('components'), ...files('lib')]) {
    for (const text of all(read(p), /(?<![\w.])(?:t|t\.rich|msg|getT\(lang\))\(\s*'((?:[^'\\]|\\.)*)'/g)) used.set(text, p);
    // t(cond ? 'a' : 'b')
    for (const m of read(p).matchAll(/(?<![\w.])t\([^()'"]*\?\s*'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)) { used.set(m[1], p); used.set(m[2], p); }
  }
  for (const [tier] of P.TIERS) used.set(tier, 'lib/pricing.js');
  used.set('Leggenda Supersonica', 'lib/pricing.js');
  for (const o of [...Object.values(P.EXTRAS), ...Object.values(P.COACHING)]) used.set(o.label, 'lib/pricing.js');
  return used;
}

function usedByServer() {
  const used = new Map();
  for (const p of files('server').filter(f => !/webhook/.test(f))) {   // the webhook answers Stripe, not people
    const s = read(p);
    for (const text of [
      ...all(s, /error: '((?:[^'\\]|\\.)*)'/g), ...all(s, /\bfail\('((?:[^'\\]|\\.)*)'\)/g),
      ...all(s, /need\([^\n]*?, \d{3}, '((?:[^'\\]|\\.)*)'\)/g), ...all(s, /[?:] '([A-ZÈ][^']+\.)'/g), ...all(s, /, '([A-ZÈ][^']+\.)'\)/g),
      ...all(s, /(?:GENERIC|SUSPENDED) = '((?:[^'\\]|\\.)*)'/g), ...all(s, /OrderOpError\(\d+, `([^`$]+?): \$/g),
    ]) used.set(text, p);
  }
  return used;
}

test('every text on the pages has an English version', () => {
  const used = usedInPages();
  assert.ok(used.size > 200, `only ${used.size} texts found: the search is broken`);
  const missing = [...used].filter(([text]) => !(text in EN)).map(([text, p]) => `${p}: ${text}`);
  assert.deepEqual(missing, []);
});

test('every message from the server has an English version', () => {
  const used = usedByServer();
  assert.ok(used.size > 40, `only ${used.size} messages found: the search is broken`);
  const missing = [...used].filter(([text]) => !(text in EN)).map(([text, p]) => `${p}: ${text}`);
  assert.deepEqual(missing, []);
});

test('no translation is left over, and each keeps the {values} and <tags> of the original', () => {
  const used = new Set([...usedInPages().keys(), ...usedByServer().keys()]);
  assert.deepEqual(Object.keys(EN).filter(k => !used.has(k)), []);
  const marks = s => (s.match(/\{\w+\}|<\/?\w+>/g) || []).sort().join(' ');
  for (const [it, en] of Object.entries(EN)) {
    assert.ok(en.trim(), `empty translation: ${it}`);
    assert.equal(marks(en), marks(it), it);
  }
});

test('an order placed in English shows an English title on the payment page and is saved with the Italian one', () => {
  const base = { email: 'a@b.it', epic: 'Player One', consent: true, method: 'stripe', order: { kind: 'boost', from: 10, to: 21, playlist: '2v2', extras: ['prio'] } };
  const en = buildOrder({ ...base, lang: 'en' }), it = buildOrder(base);
  assert.equal(it.shownName, it.name); assert.equal(it.lang, 'it');
  assert.equal(en.name, it.name);
  assert.equal(en.shownName, 'Boost Platinum II → Supersonic Legend, 2v2 (Priority)');
  assert.equal(en.cents, it.cents);
  assert.equal(buildOrder({ ...base, lang: '../x' }).lang, 'it');
});

test('the scripts that run before the first paint: right language, no loops, nothing left in the global scope', async () => {
  const vm = require('node:vm');
  const src = read('lib/boot.js').replace(/export const/g, 'var');
  function visit(address, { stored = {}, browser = 'it-IT' } = {}) {
    const u = new URL(address, 'https://aerial.test'), store = { ...stored }, attrs = {};
    const ctx = {
      location: { pathname: u.pathname, search: u.search, hash: u.hash, replace: to => { ctx.went = to; } }, navigator: { language: browser }, URLSearchParams,
      localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
      matchMedia: () => ({ matches: false }), document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } }, went: null,
    };
    vm.createContext(ctx); vm.runInContext(src, ctx);
    const before = Object.keys(ctx).length;
    vm.runInContext(ctx.THEME_BOOT + ctx.LANG_BOOT, ctx);
    assert.equal(Object.keys(ctx).length, before, 'the scripts leave no variable behind');
    return { went: ctx.went, lang: store['aerial-lang'], foreign: 'data-foreign' in attrs, theme: attrs['data-theme'] };
  }
  const en = { 'aerial-lang': 'en' };
  assert.equal(visit('/').went, null);
  assert.equal(visit('/', { stored: en }).went, '/en');
  assert.equal(visit('/en', { stored: en }).went, null);                       // no loop
  assert.equal(visit('/en').lang, undefined);                                   // an Italian opening an English link once
  assert.equal(visit('/en', { browser: 'en-GB' }).lang, 'en');
  assert.equal(visit('/', { browser: 'en-GB' }).foreign, true);
  assert.equal(visit('/').foreign, false);
  // links in emails keep the query and the one-time tokens
  assert.equal(visit('/accedi?reset=1&lang=en#access_token=x&type=recovery').went, '/en/accedi?reset=1&lang=en#access_token=x&type=recovery');
  // the Italian version of a legal page can be read without changing the choice
  const legal = visit('/privacy?lang=it', { stored: en });
  assert.equal(legal.went, null); assert.equal(legal.lang, 'en');
});

test('PayPal brings an English buyer back to the English pages', async () => {
  const back = require('../server/api/paypal-return.js');
  const go = async url => { const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() {} }; await back({ method: 'GET', url, headers: { host: 'aerial.test' } }, r); return r.headers.Location; };
  assert.equal(await go('/api/paypal-return?lang=en&token=bad'), 'https://aerial.test/en/annullato?errore=1');
  assert.equal(await go('/api/paypal-return?token=bad'), 'https://aerial.test/annullato?errore=1');
});
