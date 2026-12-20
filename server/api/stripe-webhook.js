// POST /api/stripe-webhook — Stripe calls this when a Checkout session completes.
// The signature is checked against STRIPE_WEBHOOK_SECRET before anything is trusted.
const crypto = require('crypto');
const { readRaw, notify, send, siteUrl } = require('./_lib/pay.js');
const db = require('./_lib/db.js');
const orders = require('./_lib/orders.js');

function verify(raw, header, secret, toleranceSec = 300) {
  const parts = Object.fromEntries(String(header || '').split(',').map(p => p.split('=')).filter(p => p.length === 2));
  const t = Number(parts.t), sig = parts.v1 || '';
  if (!t || !sig || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return send(res, 503, { error: 'not configured' });
  const raw = await readRaw(req);
  if (!verify(raw, req.headers['stripe-signature'], secret)) return send(res, 400, { error: 'bad signature' });

  const event = JSON.parse(raw);
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object, md = s.metadata || {};
    // The hold is confirmed: the order on the customer's account moves to "authorized" (waiting for a booster).
    let row = null, tracked = false;
    if (db.configured() && db.isUuid(md.order_id)) {
      tracked = true;
      try {
        row = await orders.markAuthorized({ id: `eq.${md.order_id}` }, { stripe_session_id: s.id, stripe_payment_intent: s.payment_intent || null });
      } catch (e) {
        console.error('[stripe-webhook] order update failed', e);
        return send(res, 500, { error: 'order update failed' });   // Stripe retries a failed webhook for days
      }
    }
    if (!tracked || row) {   // a retried webhook (row already moved on) is not announced twice
      await notify(`Nuovo ordine${row ? ` #${row.number}` : ''} (Stripe, da assegnare): ${md.order || '?'} · ${(s.amount_total / 100).toFixed(2)} € · ${md.epic || ''} | ${s.customer_email || (s.customer_details || {}).email || ''} · ${s.id}${row ? ` → ${siteUrl(req)}/admin` : ''}`);
    }
  }
  return send(res, 200, { received: true });
};

// Vercel/Next-style hint: keep the raw body for the signature check.
module.exports.config = { api: { bodyParser: false } };
module.exports.verify = verify;
