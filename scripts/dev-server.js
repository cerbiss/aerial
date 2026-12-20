// Try the whole site on your computer without Supabase, Stripe or PayPal: node scripts/dev-server.js
// Static pages + the real /api handlers, with an in-memory fake Supabase and fake payment providers.
// Listens on 127.0.0.1 only. Everything resets when you stop it. NOT for production.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { FakeSupabase, res: reply } = require('../tests/fake-supabase.js');

const PORT = Number(process.env.PORT) || 3111;
const ROOT = path.join(__dirname, '..');
const DEV_PASSWORD = 'dev-password-123';   // for the seeded local accounts below, nothing else

process.env.STRIPE_SECRET_KEY = 'sk_test_dev';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dev';
process.env.SITE_URL = `http://127.0.0.1:${PORT}`;

const fake = new FakeSupabase({ confirmEmails: false }).install();
let sessions = 0;
fake.other = async (url) => {
  if (url.endsWith('/v1/checkout/sessions')) return reply(200, { id: `cs_dev_${++sessions}`, url: `http://127.0.0.1:${PORT}/grazie?pagamento=stripe` });
  if (url.endsWith('/capture')) return reply(200, { status: 'succeeded' });
  if (url.endsWith('/cancel')) return reply(200, { status: 'canceled' });
  return reply(404, { error: 'unmocked' });
};

const admin = fake.addUser({ email: 'admin@aerial.test', password: DEV_PASSWORD, role: 'admin', name: 'Admin' });
const ace = fake.addUser({ email: 'ace@aerial.test', password: DEV_PASSWORD, role: 'booster', name: 'Ace' });
const zen = fake.addUser({ email: 'zen@aerial.test', password: DEV_PASSWORD, role: 'booster', name: 'Zen' });
const luca = fake.addUser({ email: 'luca@aerial.test', password: DEV_PASSWORD, name: 'Luca' });
const sara = fake.addUser({ email: 'sara@aerial.test', password: DEV_PASSWORD, name: 'Sara' });
const days = n => new Date(Date.now() - n * 864e5).toISOString();
fake.addOrder({ user_id: luca, title: 'Boost da Platino II a Diamante III, 2v2', epic: 'LucaRL', amount_cents: 1440, status: 'authorized', stripe_payment_intent: 'pi_dev_1', created_at: days(0.1) });
fake.addOrder({ user_id: sara, title: 'Boost da Diamante I a Campione I, 3v3 (Priorità)', epic: 'sara.flies', amount_cents: 2480, method: 'paypal', status: 'authorized', stripe_payment_intent: null, paypal_authorization_id: 'AUTHDEV0001', created_at: days(0.3) });
fake.addOrder({ user_id: luca, title: 'Coaching 5 sessioni', kind: 'coaching', epic: 'LucaRL', amount_cents: 8500, status: 'assigned', booster_id: ace, stripe_payment_intent: 'pi_dev_2', created_at: days(1) });
fake.addOrder({ user_id: sara, title: 'Boost da Oro I a Platino I, 2v2', epic: 'sara.flies', amount_cents: 900, status: 'completed', booster_id: zen, stripe_payment_intent: 'pi_dev_3', created_at: days(6) });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };
const PUBLIC = new Set(['index.html', 'grazie.html', 'annullato.html', 'accedi.html', 'account.html', 'admin.html', 'app.css', 'app.js', 'pricing.js', 'favicon.svg', 'car.webp', 'octane.glb']);

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  try {
    // dev only: pretend the customer paid on Stripe (what the webhook does) → /dev/pay/<order id>
    if (url.pathname.startsWith('/dev/pay/')) {
      const row = fake.order(url.pathname.split('/').pop());
      if (row && row.status === 'pending') Object.assign(row, { status: 'authorized', stripe_payment_intent: 'pi_dev_' + row.number, authorized_at: new Date().toISOString() });
      res.writeHead(303, { Location: '/admin' }).end();
      return;
    }
    const m = url.pathname.match(/^\/api\/([a-z-]+)$/);
    if (m && fs.existsSync(path.join(ROOT, 'api', `${m[1]}.js`))) {
      return await require(path.join(ROOT, 'api', `${m[1]}.js`))(req, res);
    }
    let file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!PUBLIC.has(file) && PUBLIC.has(`${file}.html`)) file += '.html';   // cleanUrls
    if (!PUBLIC.has(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(path.join(ROOT, file)).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end('error');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Aerial dev server: http://127.0.0.1:${PORT}`);
  console.log(`Accounts (password ${DEV_PASSWORD}): admin@aerial.test (admin) · ace@ / zen@ (booster) · luca@ / sara@ (customer), all @aerial.test`);
});
