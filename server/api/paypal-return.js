// GET /api/paypal-return?token=<PayPal order id> — PayPal sends the buyer here after they approve the payment.
// The payment is taken server side, then the buyer sees the thank-you page. Opening the address again is safe: it
// never takes the money twice, and it is also how a payment PayPal was still checking gets recorded once it is through.
const { siteUrl, paypalCapture, paypalCaptureStatus, notify, redirect, euros } = require('./_lib/pay.js');
const db = require('./_lib/db.js');
const orders = require('./_lib/orders.js');

module.exports = async (req, res) => {
  const site = siteUrl(req);
  const query = new URL(req.url, site).searchParams;
  const id = query.get('token') || '', pages = site + (query.get('lang') === 'en' ? '/en' : '');
  const failed = () => redirect(res, `${pages}/annullato?errore=1`);
  const thanks = (waiting = false) => redirect(res, `${pages}/grazie?pagamento=paypal${waiting ? '&attesa=1' : ''}`);
  const alarm = async (o, what) => {
    console.error('[CRITICAL] PayPal payment does not settle its order', { order: o && o.id, paypal: id }, what);
    await notify(`⚠️ ORDINE ${o ? `#${o.number}` : id}: ${what} (PayPal ${id}). Controllalo su PayPal; quando è a posto apri ${site}/api/paypal-return?token=${id} per registrarlo.`);
  };
  if (!/^[A-Z0-9]{8,40}$/.test(id)) return failed();

  let order = null;
  try {
    if (db.configured()) {
      // No order, no charge: a canceled order must not be paid, and one already paid only needs the page.
      [order] = await db.select('orders', { paypal_order_id: `eq.${id}`, select: 'id,number,status,amount_cents,paypal_capture_id', limit: '1' });
      if (!order || order.status === 'canceled') return failed();
      if (order.status !== 'pending') return thanks();
    }
    const known = order && order.paypal_capture_id;
    const c = known ? await paypalCaptureStatus(known) : await paypalCapture(id);

    if (c.status === 'PENDING') {
      if (order && !known) {   // remembered, so it is not asked for again and the order stays on the customer's page
        await db.update('orders', { id: `eq.${order.id}`, status: 'eq.pending' }, { paypal_capture_id: c.id });
        await alarm(order, 'PayPal sta ancora verificando il pagamento, non assegnarlo');
      }
      return thanks(true);
    }
    if (c.status !== 'COMPLETED') return failed();
    if (order) {
      const row = c.currency === 'EUR' ? await orders.markPaid({ id: `eq.${order.id}`, amount_cents: `eq.${c.cents}` }, { paypal_capture_id: c.id }) : null;
      if (!row) {
        const [now] = await db.select('orders', { id: `eq.${order.id}`, select: 'status', limit: '1' });
        if (now && now.status !== 'pending') return thanks();   // the same page opened twice: the other one recorded it
        await alarm(order, `il pagamento non corrisponde all'ordine (atteso ${euros(order.amount_cents)} €, ricevuto ${euros(c.cents)} ${c.currency})`);
        return thanks(true);
      }
      order = row;
    }
    await notify(`Nuovo ordine${order ? ` #${order.number}` : ''} pagato con PayPal, da assegnare: ${(order && order.title) || c.description || '?'} · ${euros(c.cents)} € · ${(order && order.epic) || c.custom_id || ''} · ${id}${order ? ` → ${site}/admin` : ''}`);
    return thanks();
  } catch (e) {
    console.error('[paypal-return]', e);
    if (!e.unsure && !(e instanceof db.DbError)) return failed();   // PayPal said no: nothing was taken
    // the money may have been taken: never tell the buyer that nothing was charged
    await alarm(order, 'non sappiamo se il pagamento è riuscito, non assegnarlo');
    return thanks(true);
  }
};
