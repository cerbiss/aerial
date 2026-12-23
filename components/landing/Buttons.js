'use client';
import { scrollToEl } from '../../lib/scroll.js';
import { useLang } from '../LangProvider.js';
import { COACHING, planOf, useLanding } from './LandingProvider.js';

// "Calcola un boost di rango / in duo" on the service cards: set the calculator, then scroll to it.
export function PresetButton({ duo, children }) {
  const { actions } = useLanding();
  return (
    <button type="button" className="btn btn-line btn-sm go" onClick={() => { actions.preset(duo); const el = document.getElementById('price'); if (el) scrollToEl(el); }}>
      {children}
    </button>
  );
}

// The price on a coaching card, with what it saves. In the browser because a streamer link changes it.
export function PlanPrice({ plan }) {
  const { deal } = useLanding();
  const l = useLang(), { t } = l;
  const { cents, money, price, was } = planOf(plan, l, deal);
  const each = { single: () => t('un’ora'), five: () => t('{price} a sessione', { price: money(cents / 5) }), season: () => t('al mese') }[plan]();
  return (
    <>
      <div className="cost">{price} <small>{was ? <><s>{was}</s> </> : null}{each}</small></div>
      {plan === 'five' ? <p className="save-tag">{t('Risparmi {price} rispetto a cinque sessioni singole', { price: money(planOf('single', l, deal).cents * 5 - cents) })}</p> : null}
      {plan === 'season' ? <p className="save-tag muted-tag">{t('Circa {price} a settimana', { price: l.euro((cents * 12) / 5200, true) })}</p> : null}
    </>
  );
}

// A coaching plan: straight to the checkout.
export function PlanButton({ plan, className, children }) {
  const { openCheckout, deal } = useLanding();
  const l = useLang();
  const { checkout } = planOf(plan, l, deal);
  return <button type="button" className={`btn ${className}`} onClick={() => openCheckout({ ...checkout, label: l.t(COACHING[plan].label) })}>{children}</button>;
}

// The closing section's card: the same quote as the calculator.
export function QuoteCard() {
  const { quote, orderQuote } = useLanding();
  const { t } = useLang();
  return (
    <div className="quote-card">
      <p className="quote-label">{t('Il tuo preventivo')}</p>
      <p className="quote-route" id="qRoute">{t('{route} in {pl}', quote)}</p>
      <p className="quote-price"><span id="qPrice">{quote.price}</span> <s className="was">{quote.was}</s></p>
      <div className="ctas">
        <button type="button" className="btn btn-blue btn-lg" id="orderQuote" onClick={orderQuote}>{t('Ordina questo boost')}</button>
        <a className="btn btn-line" href="#price">{t('Modifica')}</a>
      </div>
    </div>
  );
}
