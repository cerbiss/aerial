// Stripe and PayPal over their REST APIs (no SDKs, no build step). The customer pays the whole price at
// checkout; what is not delivered goes back with a refund, in full or in part, from the admin panel.

const env = k => process.env[k] || '';
const { timedFetch } = require('./net.js');

// A call that moves money. A clear "no" (most 4xx answers) carries `refused`: nothing happened. Anything else, no
// answer, a timeout, a server error, or "the same request is still running", leaves us not knowing whether the
// money moved: the error carries `unsure`, and the caller must not treat it as a refusal.
async function moneyCall(name, url, init) {
  const unsure = message => Object.assign(new Error(`${name}: ${message}`), { unsure: true });
  let r;
  try { r = await timedFetch(url, init); } catch (e) { throw unsure('nessuna risposta'); }
  const d = await r.json().catch(() => null);
  if (r.status >= 500 || r.status === 408 || r.status === 409 || !d) throw unsure(`risposta ${r.status}`);
  if (!r.ok) throw Object.assign(new Error(`${name}: ${(d.error && d.error.message) || d.message || r.status}`), { refused: true, issues: (d.details || []).map(x => x.issue) });
  return d;
}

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
// The version of Stripe's API this code is written for. Without it Stripe uses the account's own, and a parameter it
// has dropped since (as happened with payment_method_types) stops every payment. Before raising it, compare the fields
// used here with github.com/stripe/openapi and refresh tests/stripe-params.json.
const STRIPE_VERSION = '2026-09-30.endive';
// What a customer may pay with, among the methods switched on in Stripe (Settings → Payment methods): one that is off
// there simply does not show. Only methods that say at once whether the money arrived; the ones that take days need the
// checkout.session.async_payment_* events, which the webhook does not handle. Apple Pay and Google Pay are not names
// Stripe takes here: they come with `card`, on devices that have them. Left out on purpose: Klarna (paying later) and
// Revolut Pay (this Stripe account is not eligible for it, and Stripe does not say what naming it would do).
const STRIPE_METHODS = ['card', 'paypal', 'link', 'satispay', 'amazon_pay'];
const stripeHeaders = () => {
  const key = env('STRIPE_SECRET_KEY');
  if (!key) throw new Error('Stripe non è configurato.');
  return { Authorization: `Bearer ${key}`, 'Stripe-Version': STRIPE_VERSION, 'Content-Type': 'application/x-www-form-urlencoded' };
};

async function stripeCheckout(order, site, orderId) {
  const headers = stripeHeaders();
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
    ...Object.fromEntries(STRIPE_METHODS.map((m, i) => [`allowed_payment_method_types[${i}]`, m])),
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
    method: 'POST', headers, body: form,
  });
  const d = await r.json();
  if (!r.ok || !d.url) throw new Error(`Stripe: ${(d.error && d.error.message) || r.status}`);
  return { url: d.url, id: d.id };
}

const PI = /^pi_[A-Za-z0-9_]+$/;

// Gives money back on a payment. `key` names this refund: asking twice with the same key refunds once. Stripe
// forgets keys after a day or so, so a repeated request (`again`) first looks for the refund among those made.
async function stripeRefund(paymentIntent, cents, { orderId, key, again }) {
  if (!PI.test(String(paymentIntent))) throw new Error('Manca il pagamento Stripe di questo ordine.');
  const headers = stripeHeaders();
  if (again) {
    const made = await moneyCall('Stripe', `https://api.stripe.com/v1/refunds?payment_intent=${paymentIntent}&limit=100`, { headers })
      .catch(e => { throw Object.assign(e, { unsure: true }); });
    const found = (made.data || []).find(x => x.metadata && x.metadata.key === key && ['succeeded', 'pending'].includes(x.status));
    if (found) return found;
  }
  const d = await moneyCall('Stripe', 'https://api.stripe.com/v1/refunds', {
    method: 'POST', headers: { ...headers, 'Idempotency-Key': key },
    body: new URLSearchParams({ payment_intent: paymentIntent, amount: String(cents), 'metadata[order_id]': orderId, 'metadata[key]': key }),
  });
  if (!['succeeded', 'pending'].includes(d.status)) throw Object.assign(new Error(`Stripe: ${d.failure_reason || d.status}`), { refused: true });   // pending: on its way to the bank
  return d;
}

// Closes a payment page nobody has paid on, so an order that was canceled cannot be paid afterwards.
// Returns false when it cannot be closed any more: the customer has just paid, or the page had already expired.
async function stripeExpire(sessionId) {
  const r = await timedFetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, { method: 'POST', headers: stripeHeaders(), body: '' });
  if (r.ok || r.status === 404) return true;   // 404: a page from another Stripe mode or account, which nobody can pay us on
  if (r.status >= 500) throw new Error(`Stripe: ${r.status}`);
  const g = await timedFetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, { headers: stripeHeaders() });
  const d = await g.json().catch(() => ({}));
  if (!g.ok) throw new Error(`Stripe: ${g.status}`);
  return d.status === 'expired';
}

// ---------- PayPal ----------
const paypalReady = () => !!(env('PAYPAL_CLIENT_ID') && env('PAYPAL_CLIENT_SECRET'));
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
      intent: 'CAPTURE',
      purchase_units: [{
        amount: { currency_code: 'EUR', value: euros(order.cents) },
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

const PP_ID = /^[A-Za-z0-9]{8,40}$/;
const euros = cents => (cents / 100).toFixed(2);
// What we need to know about a PayPal capture: { id, status, cents, currency }
const captureOf = c => ({ id: c.id, status: c.status, cents: Math.round(Number((c.amount || {}).value) * 100), currency: (c.amount || {}).currency_code });

// After the buyer approves on PayPal: take the payment, server side. Asking again for the same order returns the
// same capture. The status says whether the money is really here: COMPLETED yes, PENDING not yet.
async function paypalCapture(orderId) {
  const headers = { Authorization: `Bearer ${await paypalToken()}`, 'Content-Type': 'application/json' };
  const url = `${paypalBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}`;
  let d;
  try {
    d = await moneyCall('PayPal', `${url}/capture`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation', 'PayPal-Request-Id': `aerial-capture-${orderId}` } });
  } catch (e) {
    if (!(e.issues || []).includes('ORDER_ALREADY_CAPTURED')) throw e;
    d = await moneyCall('PayPal', url, { headers });
  }
  const unit = (d.purchase_units || [])[0] || {};
  const c = (((unit.payments || {}).captures) || [])[0];
  if (!c) throw new Error(`PayPal: ${d.status || 'pagamento non trovato'}`);
  return { ...captureOf(c), description: unit.description, custom_id: unit.custom_id };
}

// How a capture that was pending is doing now.
async function paypalCaptureStatus(captureId) {
  const headers = { Authorization: `Bearer ${await paypalToken()}` };
  return captureOf(await moneyCall('PayPal', `${paypalBase()}/v2/payments/captures/${encodeURIComponent(captureId)}`, { headers }));
}

async function paypalRefund(captureId, cents, { key }) {
  if (!PP_ID.test(String(captureId))) throw new Error('Manca il pagamento PayPal di questo ordine.');
  const token = await paypalToken();
  const d = await moneyCall('PayPal', `${paypalBase()}/v2/payments/captures/${captureId}/refund`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', 'PayPal-Request-Id': key },
    body: JSON.stringify({ amount: { value: euros(cents), currency_code: 'EUR' } }),
  });
  if (!['COMPLETED', 'PENDING'].includes(d.status)) throw Object.assign(new Error(`PayPal: ${d.status}`), { refused: true });
  return d;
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
  siteUrl, stripeCheckout, stripeRefund, stripeExpire, paypalReady, paypalCheckout, paypalCapture, paypalCaptureStatus, paypalRefund,
  euros, notify, readRaw, readJson, send, redirect,
};
