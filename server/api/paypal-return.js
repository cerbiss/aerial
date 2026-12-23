// GET /api/paypal-return?token=<order id> — PayPal sends the buyer here after approval.
// Authorize (hold) the payment server side, then show the thank-you page.
const { siteUrl, paypalAuthorize, notify, redirect } = require('./_lib/pay.js');
const db = require('./_lib/db.js');
const orders = require('./_lib/orders.js');

module.exports = async (req, res) => {
  const site = siteUrl(req);
  const query = new URL(req.url, site).searchParams;
  const id = query.get('token') || '', pages = site + (query.get('lang') === 'en' ? '/en' : '');
  if (!/^[A-Z0-9]{8,40}$/.test(id)) return redirect(res, `${pages}/annullato?errore=1`);
  try {
    const d = await paypalAuthorize(id);
    const unit = (d.purchase_units || [])[0] || {};
    const auth = (((unit.payments || {}).authorizations) || [])[0] || {};
    // The hold is confirmed: the order on the customer's account moves to "authorized".
    let row = null;
    if (db.configured()) {
      try { row = await orders.markAuthorized({ paypal_order_id: `eq.${id}` }, { paypal_authorization_id: auth.id || null }); }
      catch (e) { console.error('[CRITICAL] PayPal hold made but the order was not updated:', id, e); }
    }
    await notify(`Nuovo ordine${row ? ` #${row.number}` : ''} (PayPal, da assegnare): ${unit.description || '?'} · ${(auth.amount || {}).value || '?'} € · ${unit.custom_id || ''} · ordine ${id}${row ? ` → ${site}/admin` : ''}`);
    return redirect(res, `${pages}/grazie?pagamento=paypal`);
  } catch (e) {
    console.error('[paypal-return]', e);
    return redirect(res, `${pages}/annullato?errore=1`);
  }
};
