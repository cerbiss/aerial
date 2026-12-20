// POST /api/stripe-webhook — Stripe calls this when a Checkout session completes.
// The signature is checked against STRIPE_WEBHOOK_SECRET before anything is trusted.
const crypto = require('crypto');
const { readRaw, notify, send, siteUrl } = require('./_lib/pay.js');
const db = require('./_lib/db.js');
const orders = require('./_lib/orders.js');

// The header looks like  t=1700000000,v1=<hex>,v1=<hex>  (Stripe sends two v1 values for a while after
// the signing secret is rolled, one per secret): the event is genuine if any of them matches.
function verify(raw, header, secret, toleranceSec = 300) {
  let t = 0;
  const sigs = [];
  for (const part of String(header || '').split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = Number(v);
    else if (k === 'v1' && v) sigs.push(v);
  }
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex'));
  return sigs.some(sig => sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), expected));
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
        // Only the amount we priced counts as the hold for this order: the order moves on when Stripe's total
        // equals the order's, in the same currency. Anything else stays "pending" and is flagged below.
        const sameCurrency = !s.currency || String(s.currency).toLowerCase() === 'eur';
        if (sameCurrency && Number.isInteger(s.amount_total)) {
          row = await orders.markAuthorized({ id: `eq.${md.order_id}`, amount_cents: `eq.${s.amount_total}` },
            { stripe_session_id: s.id, stripe_payment_intent: s.payment_intent || null });
        }
        if (!row) {
          const [o] = await db.select('orders', { id: `eq.${md.order_id}`, select: 'id,number,status,amount_cents', limit: '1' });
          if (o && o.status === 'pending') {   // not a retry (a retry finds it already authorized): the totals disagree
            console.error('[CRITICAL] Stripe session does not match its order', { order: o.id, expected: o.amount_cents, got: s.amount_total, currency: s.currency, session: s.id });
            await notify(`⚠️ ORDINE #${o.number}: il pagamento Stripe (${s.id}) non corrisponde all'ordine (atteso ${(o.amount_cents / 100).toFixed(2)} €, ricevuto ${Number.isInteger(s.amount_total) ? (s.amount_total / 100).toFixed(2) : '?'} ${String(s.currency || '').toUpperCase()}). Controllalo su Stripe prima di assegnarlo.`);
          }
        }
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
