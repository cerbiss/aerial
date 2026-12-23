'use client';
import { useState } from 'react';
import { useLang } from '@/components/LangProvider.js';
import { rankName } from '@/lib/i18n.js';
import P from '@/lib/pricing.js';

// "12,50", "12.5" or "12" → cents; NaN for anything else
const toCents = text => (/^\d{1,5}([.,]\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text.trim().replace(',', '.')) * 100) : NaN);

// The admin gives money back: all of it, or the part that was not delivered. For a boost the part is worked out
// from the rank that was reached (the same shares the price was made of) and can be corrected by hand.
export default function RefundPanel({ o, busy, run, onClose }) {
  const { t, lang, money } = useLang();
  const left = o.amount_cents - (o.refunded_cents || 0);
  const labels = P.RANKS.map(r => r.label);
  const from = o.details ? labels.indexOf(o.details.from) : -1, to = o.details ? labels.indexOf(o.details.to) : -1;
  const ranks = from >= 0 && to > from + 1 ? labels.slice(from + 1, to) : [];      // reached part of the way
  const [part, setPart] = useState(false);
  const [reached, setReached] = useState('');
  const [text, setText] = useState('');

  const pick = label => {
    setReached(label);
    const cents = label ? P.refundFor(o.details, label, o.amount_cents) : null;
    if (cents) setText((Math.min(cents, left) / 100).toFixed(2).replace('.', lang === 'it' ? ',' : '.'));
  };
  const cents = part ? toCents(text) : left;
  const valid = Number.isInteger(cents) && cents > 0 && cents <= left;
  const all = valid && cents === left;

  const send = e => {
    e.preventDefault();
    if (!valid) return;
    const price = money(cents), who = o.customer ? o.customer.email : '?';
    if (confirm(t('Rimborsare {price} a {who}? Non si può annullare.', { price, who }))) run({ action: 'refund', order_id: o.id, amount_cents: cents }, t('Rimborsati {price}.', { price }));
  };

  return (
    <form className="refund" onSubmit={send}>
      <div className="refund-how" role="radiogroup" aria-label={t('Quanto rimborsare')}>
        <label><input type="radio" name={`how-${o.id}`} checked={!part} onChange={() => setPart(false)} /> {t('Tutto: {price}', { price: money(left) })}</label>
        <label><input type="radio" name={`how-${o.id}`} checked={part} onChange={() => setPart(true)} /> {t('Solo una parte')}</label>
      </div>
      {part ? (
        <div className="refund-part">
          {ranks.length ? (
            <label className="f"><span>{t('Rango raggiunto')}</span>
              <select value={reached} onChange={e => pick(e.target.value)}>
                <option value="">{t('Scegli il rango')}</option>
                {ranks.map(l => <option key={l} value={l}>{rankName(t, l)}</option>)}
              </select>
            </label>
          ) : null}
          <label className="f"><span>{t('Importo in euro')}</span>
            <input type="text" inputMode="decimal" value={text} onChange={e => { setText(e.target.value); setReached(''); }} placeholder={lang === 'it' ? '0,00' : '0.00'} aria-invalid={Boolean(text) && !valid} />
          </label>
        </div>
      ) : null}
      <p className="small muted">
        {part && text && !valid ? t('Scrivi un importo fino a {price}.', { price: money(left) })
          : all ? t('L’ordine si chiude come rimborsato.') : t('L’ordine si chiude come completato, con la parte rimborsata.')}{' '}
        {t('Stripe e PayPal non restituiscono le loro commissioni.')}
      </p>
      <div className="btns">
        <button type="submit" className="btn btn-sm btn-danger" disabled={busy || !valid}>{valid ? t('Rimborsa {price}', { price: money(cents) }) : t('Rimborsa')}</button>
        <button type="button" className="btn btn-sm" onClick={onClose}>{t('Indietro')}</button>
      </div>
    </form>
  );
}
