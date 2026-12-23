// POST /api/checkout → { url } of the Stripe or PayPal page where the buyer pays.
//
// With accounts configured (SUPABASE_* set) only signed-in customers can order: the order is saved on
// their account first, then handed to the provider, and the account's email is the one used.
// Without them the site keeps working as a guest checkout, exactly as before accounts existed.
const { buildOrder, OrderError } = require('./_lib/order.js');
const { siteUrl, stripeCheckout, paypalCheckout, paypalReady, readJson, send } = require('./_lib/pay.js');
const { requireUser } = require('./_lib/auth.js');
const { sameOrigin } = require('./_lib/http.js');
const O = require('./_lib/orders.js');
const db = require('./_lib/db.js');
const limit = require('./_lib/limit.js');
const partners = require('./_lib/partners.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { error: 'Metodo non consentito.' }); }
  const accounts = db.configured();
  let who = null;
  if (accounts) {
    if (!sameOrigin(req)) return send(res, 403, { error: 'Richiesta non valida.' });
    who = await requireUser(req, res);
    if (!who) return;
    // Every call saves an order and opens a payment page: 12 an hour per account is far more than a
    // customer needs, and stops a script from filling the orders table (shared by every instance).
    if (limit.refuse(res, send, await limit.check('checkout', who.profile.id, 12, 3600), 'Hai aperto troppi pagamenti in poco tempo: riprova tra un po’.')) return;
  }

  let order, body;
  try {
    body = await readJson(req);
    const input = body && typeof body === 'object' ? { ...body } : null;
    if (input && who) input.email = who.user.email;   // the email is the account's, whatever the browser says
    order = buildOrder(input);
  } catch (e) {
    return send(res, 400, { error: e instanceof OrderError ? e.message : 'Richiesta non valida.' });
  }

  if (order.method === 'paypal' && !paypalReady()) return send(res, 400, { error: 'PayPal non è disponibile per ora: scegli la carta.' });

  if (who) {
    try { await partners.applyTo(order, req, who.profile, body.from); } catch (e) {
      if (e instanceof O.OrderOpError) return send(res, e.status, { error: e.message });
      console.error('[checkout] link', e);
      return send(res, 503, { error: 'Non riesco a verificare lo sconto in questo momento. Riprova tra poco.' });
    }
  }
  // Never charge more than the page said: a discount can run out, or a price change, while the form is open.
  if (Number.isInteger(body.shown_cents) && order.cents > body.shown_cents) return send(res, 409, { error: 'Il prezzo è cambiato mentre ordinavi: ricarica la pagina.' });

  let row = null;
  if (who) {
    try { row = await O.create(who.profile, order); } catch (e) {
      console.error('[checkout] order', e);
      return send(res, 503, { error: 'Non riesco a salvare l’ordine in questo momento. Riprova tra poco.' });
    }
  }
  try {
    const site = siteUrl(req);
    const out = order.method === 'stripe'
      ? await stripeCheckout(order, site, row && row.id)
      : await paypalCheckout(order, site, row && row.id);
    if (row) {
      await O.attachProvider(row.id, order.method === 'stripe' ? { stripe_session_id: out.id } : { paypal_order_id: out.id });
      if (!who.profile.epic_name) db.update('profiles', { id: `eq.${who.profile.id}` }, { epic_name: order.epic }).catch(() => {});
    }
    return send(res, 200, { url: out.url });
  } catch (e) {
    console.error('[checkout]', e);
    if (row) await O.abandon(row.id, e.message).catch(() => {});
    return send(res, 503, { error: paypalReady() ? 'Il pagamento non è disponibile in questo momento. Riprova tra poco o scegli l’altro metodo.' : 'Il pagamento non è disponibile in questo momento. Riprova tra poco.' });
  }
};
