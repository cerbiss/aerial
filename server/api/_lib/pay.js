// Stripe and PayPal over their REST APIs (no SDKs, no build step). Both only AUTHORIZE the
// payment: the amount is held on the buyer's card or PayPal and captured from the Stripe or
// PayPal dashboard once a booster or coach accepts the order ("pay only when a booster accepts").

const env = k => process.env[k] || '';
const { timedFetch } = require('./net.js');

// The address the site links back to (payment return pages, the links in confirmation and reset emails).
// In production it never comes from a request header: a forged Host or X-Forwarded-Host must not be able
// to steer a reset link or a payment return somewhere else. Order: SITE_URL if set, else the project's own
// production domain (Vercel provides it), else, for local runs and previews, the request's host.
function siteUrl(req) {
  if (env('SITE_URL')) return env('SITE_URL').replace(/\/+$/, '');
  if (env('VERCEL_ENV') === 'production' && /^[a-z0-9.-]+$/i.test(env('VERCEL_PROJECT_PRODUCTION_URL'))) return `https://${env('VERCEL_PROJECT_PRODUCTION_URL')}`;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `https://${host}`;
}

// ---------- Stripe ----------
async function stripeCheckout(order, site, orderId) {
  const key = env('STRIPE_SECRET_KEY');
  if (!key) throw new Error('Stripe non è configurato.');
  const form = new URLSearchParams({
    mode: 'payment',
    locale: order.lang,
    customer_email: order.email,
    success_url: `${site}${order.lang === 'en' ? '/en' : ''}/grazie?pagamento=stripe&ordine={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}${order.lang === 'en' ? '/en' : ''}/annullato`,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(order.cents),
    'line_items[0][price_data][product_data][name]': order.shownName,
    'payment_intent_data[capture_method]': 'manual',   // hold now, charge when the order is accepted
    'payment_intent_data[description]': order.shownName,   // may be printed on Stripe's receipt
    'payment_intent_data[metadata][epic]': order.epic,
    'metadata[epic]': order.epic,
    'metadata[order]': order.name,
  });
  if (orderId) {   // ties the payment to the account's order row: the webhook finds the order by this id
    form.set('client_reference_id', orderId);
    form.set('metadata[order_id]', orderId);
    form.set('payment_intent_data[metadata][order_id]', orderId);
  }
  const r = await timedFetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const d = await r.json();
  if (!r.ok || !d.url) throw new Error(`Stripe: ${(d.error && d.error.message) || r.status}`);
  return { url: d.url, id: d.id };
}

const stripeKey = () => {
  const k = env('STRIPE_SECRET_KEY');
  if (!k) throw new Error('Stripe non è configurato.');
  return k;
};
const PI = /^pi_[A-Za-z0-9_]+$/;

// Charge a held payment: at checkout the amount was only authorized (capture_method=manual).
async function stripeCapture(paymentIntent, orderId) {
  if (!PI.test(String(paymentIntent))) throw new Error('Manca il pagamento Stripe di questo ordine.');
  const r = await timedFetch(`https://api.stripe.com/v1/payment_intents/${paymentIntent}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stripeKey()}`, 'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': `aerial-capture-${orderId}`,   // a retry after a lost answer cannot charge twice
    },
    body: '',
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status !== 'succeeded') throw new Error(`Stripe: ${(d.error && d.error.message) || 'incasso non riuscito'}`);
  return d;
}

// Release a hold: the customer is never charged.
async function stripeCancel(paymentIntent) {
  if (!PI.test(String(paymentIntent))) throw new Error('Manca il pagamento Stripe di questo ordine.');
  const key = stripeKey();
  const r = await timedFetch(`https://api.stripe.com/v1/payment_intents/${paymentIntent}/cancel`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: '',
  });
  const d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  if (d.error && d.error.code === 'payment_intent_unexpected_state') {   // a hold that lapsed (about 7 days) is already released
    const g = await timedFetch(`https://api.stripe.com/v1/payment_intents/${paymentIntent}`, { headers: { Authorization: `Bearer ${key}` } });
    const pi = await g.json().catch(() => ({}));
    if (g.ok && pi.status === 'canceled') return pi;
  }
  throw new Error(`Stripe: ${(d.error && d.error.message) || 'blocco non rilasciato'}`);
}

// ---------- PayPal ----------
const paypalBase = () => (env('PAYPAL_ENV') === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

async function paypalToken() {
  const id = env('PAYPAL_CLIENT_ID'), secret = env('PAYPAL_CLIENT_SECRET');
  if (!id || !secret) throw new Error('PayPal non è configurato.');
  const r = await timedFetch(`${paypalBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error(`PayPal token: ${r.status}`);
  return d.access_token;
}

async function paypalCheckout(order, site, orderId) {
  const token = await paypalToken();
  const r = await timedFetch(`${paypalBase()}/v2/checkout/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      intent: 'AUTHORIZE',   // hold now, capture when the order is accepted
      purchase_units: [{
        amount: { currency_code: 'EUR', value: (order.cents / 100).toFixed(2) },
        description: order.shownName.slice(0, 127),
        custom_id: (orderId || `${order.epic} | ${order.email}`).slice(0, 127),
      }],
      payment_source: { paypal: { experience_context: {
        brand_name: 'Aerial', locale: order.lang === 'en' ? 'en-GB' : 'it-IT', shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW',
        return_url: `${site}/api/paypal-return${order.lang === 'en' ? '?lang=en' : ''}`, cancel_url: `${site}${order.lang === 'en' ? '/en' : ''}/annullato`,
      } } },
    }),
  });
  const d = await r.json();
  const link = (d.links || []).find(l => l.rel === 'payer-action');
  if (!r.ok || !link) throw new Error(`PayPal: ${d.message || r.status}`);
  return { url: link.href, id: d.id };
}

// After the buyer approves on PayPal: authorize the order (the hold), server side.
async function paypalAuthorize(orderId) {
  const token = await paypalToken();
  const r = await timedFetch(`${paypalBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}/authorize`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const d = await r.json();
  if (!r.ok || d.status !== 'COMPLETED') throw new Error(`PayPal authorize: ${d.message || d.status || r.status}`);
  return d;
}

const PP_ID = /^[A-Za-z0-9]{8,40}$/;

// Charge a PayPal authorization once the order has a booster.
async function paypalCapture(authorizationId, orderId) {
  if (!PP_ID.test(String(authorizationId))) throw new Error('Manca l’autorizzazione PayPal di questo ordine.');
  const token = await paypalToken();
  const r = await timedFetch(`${paypalBase()}/v2/payments/authorizations/${authorizationId}/capture`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `aerial-capture-${orderId}` },
    body: JSON.stringify({ final_capture: true }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status !== 'COMPLETED') throw new Error(`PayPal: ${d.message || d.status || r.status}`);
  return d;
}

// Release a PayPal authorization: the buyer is never charged.
async function paypalVoid(authorizationId) {
  if (!PP_ID.test(String(authorizationId))) throw new Error('Manca l’autorizzazione PayPal di questo ordine.');
  const token = await paypalToken();
  const r = await timedFetch(`${paypalBase()}/v2/payments/authorizations/${authorizationId}/void`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (r.ok) return true;
  const d = await r.json().catch(() => ({}));
  if ((d.details || []).some(x => x.issue === 'AUTHORIZATION_VOIDED')) return true;   // already released
  throw new Error(`PayPal: ${d.message || r.status}`);
}

// ---------- order notifications (Discord or any webhook that takes { content }) ----------
async function notify(text) {
  console.log('[order]', text);
  const url = env('ORDER_WEBHOOK_URL');
  if (!url) return;
  try {
    await timedFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text.slice(0, 1900) }) });
  } catch (e) { console.error('[order] notify failed', e); }
}

// ---------- tiny http helpers ----------
async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks).toString('utf8');
}
async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = typeof req.body === 'string' ? req.body : await readRaw(req);
  if (raw.length > 10000) throw new Error('too large');
  return JSON.parse(raw || '{}');
}
function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}
function redirect(res, location) {
  res.statusCode = 303;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

module.exports = {
  siteUrl, stripeCheckout, stripeCapture, stripeCancel, paypalCheckout, paypalAuthorize, paypalCapture, paypalVoid,
  notify, readRaw, readJson, send, redirect,
};
