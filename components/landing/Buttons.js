'use client';
import { scrollToEl } from '../../lib/scroll.js';
import { COACHING, money0, useLanding } from './LandingProvider.js';

// "Calcola un boost di rango / in duo" on the service cards: set the calculator, then scroll to it.
export function PresetButton({ duo, children }) {
  const { actions } = useLanding();
  return (
    <button type="button" className="btn btn-line btn-sm" onClick={() => { actions.preset(duo); const el = document.getElementById('price'); if (el) scrollToEl(el); }}>
      {children}
    </button>
  );
}

// A coaching plan: straight to the checkout, whole euros as on the cards.
export function PlanButton({ plan, className, children }) {
  const { openCheckout } = useLanding();
  const p = COACHING[plan];
  return <button type="button" className={`btn ${className}`} onClick={() => openCheckout({ order: { kind: 'coaching', plan }, label: p.label, price: money0(p.eur) })}>{children}</button>;
}

// The closing section's card: the same quote as the calculator.
export function QuoteCard() {
  const { quote, orderQuote } = useLanding();
  return (
    <div className="quote-card">
      <p className="quote-label">Il tuo preventivo</p>
      <p className="quote-route" id="qRoute">{`${quote.route} in ${quote.pl}`}</p>
      <p className="quote-price" id="qPrice">{quote.price}</p>
      <div className="ctas">
        <button type="button" className="btn btn-blue btn-lg" id="orderQuote" onClick={orderQuote}>Ordina questo boost</button>
        <a className="btn btn-line" href="#price">Modifica</a>
      </div>
    </div>
  );
}
