// POST /api/stripe-webhook — Stripe calls this when a Checkout session completes.
// The signature is checked against STRIPE_WEBHOOK_SECRET before anything is trusted.
const crypto = require('crypto');
const { readRaw, notify, send, siteUrl, euros } = require('./_lib/pay.js');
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
    const paid = s.payment_status === 'paid', total = Number.isInteger(s.amount_total) ? s.amount_total : null;
    const got = `${total === null ? '?' : euros(total)} ${String(s.currency || '').toUpperCase()}`;
    let row = null, tracked = false;
    if (db.configured() && db.isUuid(md.order_id)) {
      tracked = true;
      try {
        // The order moves to "paid" only when the money is in and is exactly the amount we priced, in euros.
        // Anything else changes nothing and is flagged below.
        if (paid && total !== null && String(s.currency).toLowerCase() === 'eur') {
          row = await orders.markPaid({ id: `eq.${md.order_id}`, amount_cents: `eq.${total}` },
            { stripe_session_id: s.id, stripe_payment_intent: s.payment_intent || null });
        }
        if (!row) {
          const [o] = await db.select('orders', { id: `eq.${md.order_id}`, select: 'id,number,status,amount_cents', limit: '1' });
          const wrong = !o ? 'non risulta nel database'                       // a retry finds the order already moved on: nothing wrong
            : o.status === 'canceled' && paid ? 'era stato annullato: rimborsalo da Stripe'
              : o.status !== 'pending' ? ''
                : !paid ? 'il pagamento non è ancora confermato: non assegnarlo'
                  : `il pagamento non corrisponde all'ordine (atteso ${euros(o.amount_cents)} €)`;
          if (wrong) {
            console.error('[CRITICAL] Stripe session does not settle its order', { order: md.order_id, status: o && o.status, expected: o && o.amount_cents, got: s.amount_total, currency: s.currency, payment_status: s.payment_status, session: s.id });
            await notify(`⚠️ ORDINE ${o ? `#${o.number}` : md.order_id}: ${wrong}. Ricevuto ${got} su Stripe (${s.id}): controllalo lì.`);
          }
        }
      } catch (e) {
        console.error('[stripe-webhook] order update failed', e);
        return send(res, 500, { error: 'order update failed' });   // Stripe retries a failed webhook for days
      }
    }
    if (row || (!tracked && paid)) {   // a retried webhook (row already moved on) is not announced twice
      await notify(`Nuovo ordine${row ? ` #${row.number}` : ''} pagato con Stripe, da assegnare: ${md.order || '?'} · ${got} · ${md.epic || ''} | ${s.customer_email || (s.customer_details || {}).email || ''} · ${s.id}${row ? ` → ${siteUrl(req)}/admin` : ''}`);
    }
  }
  return send(res, 200, { received: true });
};

// Vercel/Next-style hint: keep the raw body for the signature check.
module.exports.config = { api: { bodyParser: false } };
module.exports.verify = verify;
