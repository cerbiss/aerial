// Fake Supabase, Stripe and PayPal, in memory, for trying the whole site on your computer without
// any account: `npm run dev:fake` (or `npm run build && npm run start:fake`) → http://127.0.0.1:3111
// Loaded by instrumentation.js only when AERIAL_FAKE=1. Everything resets when the server stops. NOT for production.
const { FakeSupabase, res: reply } = require('../tests/fake-supabase.js');

const PASSWORD = 'dev-password-123';   // for the seeded local accounts below, nothing else

function installFake(port = Number(process.env.PORT) || 3111) {
  process.env.STRIPE_SECRET_KEY = 'sk_test_dev';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dev';
  process.env.SITE_URL = `http://127.0.0.1:${port}`;

  const fake = new FakeSupabase({ confirmEmails: false }).install();
  let sessions = 0;
  fake.other = async (url) => {
    if (url.endsWith('/v1/checkout/sessions')) return reply(200, { id: `cs_dev_${++sessions}`, url: `http://127.0.0.1:${port}/grazie?pagamento=stripe` });
    if (url.endsWith('/capture')) return reply(200, { status: 'succeeded' });
    if (url.endsWith('/cancel')) return reply(200, { status: 'canceled' });
    return reply(404, { error: 'unmocked' });
  };

  fake.addUser({ email: 'admin@aerial.test', password: PASSWORD, role: 'admin', name: 'Admin' });
  const ace = fake.addUser({ email: 'ace@aerial.test', password: PASSWORD, role: 'booster', name: 'Ace' });
  const zen = fake.addUser({ email: 'zen@aerial.test', password: PASSWORD, role: 'booster', name: 'Zen' });
  const luca = fake.addUser({ email: 'luca@aerial.test', password: PASSWORD, name: 'Luca' });
  const sara = fake.addUser({ email: 'sara@aerial.test', password: PASSWORD, name: 'Sara' });
  const days = n => new Date(Date.now() - n * 864e5).toISOString();
  fake.addOrder({ user_id: luca, title: 'Boost Platino II → Diamante III, 2v2', epic: 'LucaRL', amount_cents: 1440, status: 'authorized', stripe_payment_intent: 'pi_dev_1', created_at: days(0.1) });
  fake.addOrder({ user_id: sara, title: 'Boost Diamante I → Campione I, 3v3 (Priorità)', epic: 'sara.flies', amount_cents: 2480, method: 'paypal', status: 'authorized', stripe_payment_intent: null, paypal_authorization_id: 'AUTHDEV0001', created_at: days(0.3) });
  const coaching = fake.addOrder({ user_id: luca, title: 'Coaching: cinque sessioni', kind: 'coaching', epic: 'LucaRL', amount_cents: 8500, status: 'assigned', booster_id: ace, stripe_payment_intent: 'pi_dev_2', created_at: days(1) });
  fake.addOrder({ user_id: sara, title: 'Boost Oro I → Platino I, 2v2', epic: 'sara.flies', amount_cents: 900, status: 'completed', booster_id: zen, stripe_payment_intent: 'pi_dev_3', created_at: days(6), completed_at: days(4) });
  const climb = fake.addOrder({ user_id: luca, title: 'Boost Diamante I → Campione I, 2v2', epic: 'LucaRL', amount_cents: 1600, status: 'active', booster_id: zen, stripe_payment_intent: 'pi_dev_4', created_at: days(2) });

  // a little chat history, with something unread for Luca
  fake.addMessage(coaching.id, luca, 'Ciao! Io di solito gioco la sera, dopo le 20.', days(0.9));
  fake.addMessage(coaching.id, ace, 'Perfetto, anche io. Ti va giovedì alle 21 per la prima sessione?', days(0.8));
  fake.addMessage(coaching.id, luca, 'Giovedì va benissimo.', days(0.7));
  fake.addMessage(coaching.id, ace, 'Ottimo. Intanto salva due replay di partite perse in 2v2: partiamo da lì.', days(0.2));
  fake.addMessage(climb.id, zen, 'Inizio adesso.', days(0.1));

  console.log(`[fake] Supabase, Stripe and PayPal are simulated. Accounts (password ${PASSWORD}): admin@aerial.test (admin) · ace@ / zen@ (booster) · luca@ / sara@ (customer), all @aerial.test`);
  return fake;
}

module.exports = { installFake, PASSWORD };
