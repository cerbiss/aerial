'use client';
import { scrollToEl } from '../../lib/scroll.js';
import { useLang } from '../LangProvider.js';
import { COACHING, useLanding } from './LandingProvider.js';

// "Calcola un boost di rango / in duo" on the service cards: set the calculator, then scroll to it.
export function PresetButton({ duo, children }) {
  const { actions } = useLanding();
  return (
    <button type="button" className="btn btn-line btn-sm go" onClick={() => { actions.preset(duo); const el = document.getElementById('price'); if (el) scrollToEl(el); }}>
      {children}
    </button>
  );
}

// A coaching plan: straight to the checkout, whole euros as on the cards.
export function PlanButton({ plan, className, children }) {
  const { openCheckout } = useLanding();
  const { t, euro } = useLang();
  const p = COACHING[plan];
  return <button type="button" className={`btn ${className}`} onClick={() => openCheckout({ order: { kind: 'coaching', plan }, label: t(p.label), price: euro(p.eur, true) })}>{children}</button>;
}

// The closing section's card: the same quote as the calculator.
export function QuoteCard() {
  const { quote, orderQuote } = useLanding();
  const { t } = useLang();
  return (
    <div className="quote-card">
      <p className="quote-label">{t('Il tuo preventivo')}</p>
      <p className="quote-route" id="qRoute">{t('{route} in {pl}', quote)}</p>
      <p className="quote-price" id="qPrice">{quote.price}</p>
      <div className="ctas">
        <button type="button" className="btn btn-blue btn-lg" id="orderQuote" onClick={orderQuote}>{t('Ordina questo boost')}</button>
        <a className="btn btn-line" href="#price">{t('Modifica')}</a>
      </div>
    </div>
  );
}
