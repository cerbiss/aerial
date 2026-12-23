// Fake Supabase, Stripe and PayPal, in memory, for trying the whole site on your computer without
// any account: `npm run dev:fake` (or `npm run build && npm run start:fake`) → http://127.0.0.1:3111
// Loaded by instrumentation.js only when AERIAL_FAKE=1. Everything resets when the server stops. NOT for production.
const { FakeSupabase, res: reply } = require('../tests/fake-supabase.js');
const { stripeSays } = require('../tests/stripe-says.js');

const PASSWORD = 'dev-password-123';   // for the seeded local accounts below, nothing else

function installFake(port = Number(process.env.PORT) || 3111) {
  process.env.STRIPE_SECRET_KEY = 'sk_test_dev';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dev';
  process.env.PAYPAL_CLIENT_ID = 'dev'; process.env.PAYPAL_CLIENT_SECRET = 'dev'; delete process.env.PAYPAL_ENV;
  process.env.SITE_URL = `http://127.0.0.1:${port}`;

  const fake = new FakeSupabase({ confirmEmails: false }).install();
  let sessions = 0;
  const paypal = {};   // order id → the amount it was opened for
  fake.other = async (url, init = {}) => {
    const no = stripeSays(url, init);
    if (no) return reply(400, { error: { message: no } });
    if (url.endsWith('/v1/checkout/sessions')) {
      const id = `cs_dev_${++sessions}`, order = fake.order(new URLSearchParams(String(init.body)).get('metadata[order_id]'));
      // what the webhook does on the real site, a moment later
      setTimeout(() => { if (order && order.status === 'pending') Object.assign(order, { status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent: `pi_dev_cs${sessions}` }); }, 1000).unref();
      return reply(200, { id, url: `http://127.0.0.1:${port}/grazie?pagamento=stripe&ordine=${id}` });
    }
    if (url.endsWith('/v2/checkout/orders')) {
      const id = `PPDEV${String(++sessions).padStart(6, '0')}`, body = JSON.parse(init.body);
      paypal[id] = body.purchase_units[0].amount;
      const back = body.payment_source.paypal.experience_context.return_url;
      return reply(200, { id, links: [{ rel: 'payer-action', href: `${back}${back.includes('?') ? '&' : '?'}token=${id}` }] });
    }
    const pp = /\/v2\/checkout\/orders\/(\w+)\/capture$/.exec(url);
    if (pp) return reply(201, { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: `CAP${pp[1]}`, status: 'COMPLETED', amount: paypal[pp[1]] }] } }] });
    if (url.endsWith('/expire')) return reply(200, { status: 'expired' });
    if (url.endsWith('/v1/refunds')) return reply(200, { id: 're_dev', status: 'succeeded' });
    if (url.includes('/v1/refunds?')) return reply(200, { data: [] });
    if (url.endsWith('/v1/oauth2/token')) return reply(200, { access_token: 'dev' });
    if (/\/v2\/payments\/captures\/\w+\/refund$/.test(url)) return reply(201, { id: 'RFDEV', status: 'COMPLETED' });
    return reply(404, { error: 'unmocked' });
  };

  fake.addUser({ email: 'admin@aerial.test', password: PASSWORD, role: 'admin', name: 'Admin' });
  const ace = fake.addUser({ email: 'ace@aerial.test', password: PASSWORD, role: 'booster', name: 'Ace' });
  const zen = fake.addUser({ email: 'zen@aerial.test', password: PASSWORD, role: 'booster', name: 'Zen' });
  const luca = fake.addUser({ email: 'luca@aerial.test', password: PASSWORD, name: 'Luca' });
  const sara = fake.addUser({ email: 'sara@aerial.test', password: PASSWORD, name: 'Sara' });
  const days = n => new Date(Date.now() - n * 864e5).toISOString();
  const boost = (from, to, playlist, extras = []) => ({ title: `Boost ${from} → ${to}, ${playlist}${extras.length ? ` (${extras.join(', ')})` : ''}`, details: { from, to, playlist, extras } });
  // one order in every state the panels can show
  fake.addOrder({ user_id: luca, ...boost('Platino II', 'Diamante III', '2v2'), epic: 'LucaRL', amount_cents: 1440, status: 'paid', stripe_payment_intent: 'pi_dev_1', created_at: days(0.1) });
  fake.addOrder({ user_id: sara, ...boost('Diamante I', 'Campione I', '3v3', ['Priorità']), epic: 'sara.flies', amount_cents: 2016, method: 'paypal', status: 'paid', stripe_payment_intent: null, paypal_capture_id: 'CAPDEV000001', created_at: days(0.3) });
  const coaching = fake.addOrder({ user_id: luca, title: 'Coaching: cinque sessioni', details: { plan: 'five' }, kind: 'coaching', epic: 'LucaRL', amount_cents: 8500, status: 'assigned', booster_id: ace, stripe_payment_intent: 'pi_dev_2', created_at: days(1) });
  const climb = fake.addOrder({ user_id: sara, ...boost('Diamante I', 'Campione I', '2v2'), epic: 'sara.flies', amount_cents: 1600, status: 'active', booster_id: zen, stripe_payment_intent: 'pi_dev_4', created_at: days(2) });
  const done = fake.addOrder({ user_id: luca, ...boost('Oro III', 'Platino III', '2v2'), epic: 'LucaRL', amount_cents: 720, status: 'delivered', booster_id: zen, stripe_payment_intent: 'pi_dev_5', created_at: days(3), delivered_at: days(0.4) });
  fake.addOrder({ user_id: sara, ...boost('Oro I', 'Platino I', '2v2'), epic: 'sara.flies', amount_cents: 560, status: 'completed', booster_id: zen, stripe_payment_intent: 'pi_dev_3', created_at: days(6), delivered_at: days(4.5), completed_at: days(4) });
  fake.addOrder({ user_id: luca, ...boost('Platino III', 'Campione I', '1v1'), epic: 'LucaRL', amount_cents: 2200, refunded_cents: 880, status: 'completed', booster_id: ace, stripe_payment_intent: 'pi_dev_6', created_at: days(9), completed_at: days(7), refunded_at: days(7) });

  // two streamers: Raged has his own link and brought Nova in; one order finished, one on the way, one old payment
  const ragedUser = fake.addUser({ email: 'raged@aerial.test', password: PASSWORD, name: 'Raged' });
  const nova = fake.addUser({ email: 'nova@aerial.test', password: PASSWORD, name: 'Nova' });
  const raged = fake.addPartner({ slug: 'raged', name: 'Raged', user_id: ragedUser, share_pct: 20, created_at: days(20) });
  const novaLink = fake.addPartner({ slug: 'nova', name: 'Nova', user_id: nova, brought_by: raged.id, created_at: days(15) });
  const fromLink = (p, o) => ({ user_id: sara, kind: 'coaching', title: 'Coaching: cinque sessioni', details: { plan: 'five' }, epic: 'sara.flies', amount_cents: 8075, discount_cents: 425, partner_id: p.id, partner_pct: p.share_pct,
    ...(p.brought_by ? { finder_id: p.brought_by, finder_pct: p.finder_pct } : {}), booster_id: ace, ...o });
  fake.addOrder(fromLink(raged, { status: 'completed', stripe_payment_intent: 'pi_dev_7', created_at: days(14), completed_at: days(5) }));
  fake.addOrder(fromLink(novaLink, { status: 'completed', stripe_payment_intent: 'pi_dev_8', created_at: days(12), completed_at: days(3) }));
  fake.addOrder(fromLink(novaLink, { user_id: luca, epic: 'LucaRL', status: 'active', stripe_payment_intent: 'pi_dev_9', created_at: days(2) }));
  fake.tables.partner_payouts.push({ id: ++fake.seq.partner_payouts, partner_id: raged.id, n: 1, cents: 1000, undoes: null, actor_id: null, created_at: days(4) });

  // a little chat history, with something unread for Luca
  fake.addMessage(coaching.id, luca, 'Ciao! Io di solito gioco la sera, dopo le 20.', days(0.9));
  fake.addMessage(coaching.id, ace, 'Perfetto, anche io. Ti va giovedì alle 21 per la prima sessione?', days(0.8));
  fake.addMessage(coaching.id, luca, 'Giovedì va benissimo.', days(0.7));
  fake.addMessage(coaching.id, ace, 'Ottimo. Intanto salva due replay di partite perse in 2v2: partiamo da lì.', days(0.2));
  fake.addMessage(climb.id, zen, 'Inizio adesso.', days(0.1));
  fake.addMessage(done.id, zen, 'Obiettivo raggiunto! Controlla e fammi sapere.', days(0.4));

  console.log(`[fake] Supabase, Stripe and PayPal are simulated. Accounts (password ${PASSWORD}): admin@aerial.test (admin) · ace@ / zen@ (booster) · luca@ / sara@ (customer) · raged@ / nova@ (streamers, links /r/raged and /r/nova), all @aerial.test`);
  return fake;
}

module.exports = { installFake, PASSWORD };
