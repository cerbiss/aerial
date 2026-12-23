'use client';
import { useEffect, useRef, useState } from 'react';
import P from '../../lib/pricing.js';
import { getSession } from '../../lib/session.js';
import { useLang } from '../LangProvider.js';
import Swap from '../Swap.js';
import FoundUs, { useFoundUs } from './FoundUs.js';
import { useLanding } from './LandingProvider.js';

// where the visitor last pressed: the dialog grows out of the button that opened it
let pressed = null;
if (typeof window !== 'undefined') addEventListener('pointerdown', e => { pressed = [e.clientX, e.clientY]; }, { passive: true });

// The order dialog: summary → email and Epic name → Stripe or PayPal. The server re-prices everything, so the
// numbers shown here are only a preview. With accounts switched on, a visitor who is not signed in sees the
// sign-in gate instead of the form (and the quote stays saved while they sign in).
export default function Checkout() {
  const { pending, closeCheckout, deal: linkDeal } = useLanding();
  const { lang, t, href } = useLang();
  const back = encodeURIComponent(href('/#price'));
  const shown = useRef(null);                                // the last order, still readable while the dialog closes
  if (pending) shown.current = pending;
  const dialog = useRef(null), emailRef = useRef(null), epicRef = useRef(null), loginRef = useRef(null);
  const [auth, setAuth] = useState({ enabled: false, user: null, paypal: false });
  const { list = 0, money = String, label = '' } = shown.current || {};
  const found = useFoundUs(linkDeal);
  const cents = found.deal ? P.off(list, found.deal.pct) : list, price = money(cents);
  const [email, setEmail] = useState('');
  const [epic, setEpic] = useState('');
  const [method, setMethod] = useState('stripe');
  const [consent, setConsent] = useState(false);
  const [waiver, setWaiver] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // open when an order is chosen; learn who is signed in first, so the right view shows straight away
  useEffect(() => {
    if (!pending) return undefined;
    let live = true;
    setErr(''); setBusy(false); setConsent(false); setWaiver(false);
    (async () => {
      const a = await getSession();
      if (!live) return;
      setAuth(a);
      if (a.user) { setEmail(a.user.email); setEpic(e => e || a.user.epic_name || ''); }
      else if (!a.enabled) { try { setEmail(e => e || localStorage.getItem('aerial-email') || ''); } catch (e) { /* private mode */ } }
      const d = dialog.current;
      if (d && !d.open) {
        if (d.showModal) d.showModal(); else d.setAttribute('open', '');
        const w = d.offsetWidth, h = d.offsetHeight;
        d.style.transformOrigin = pressed ? `${pressed[0] - (innerWidth - w) / 2}px ${pressed[1] - (innerHeight - h) / 2}px` : '';
      }
      // focus lands on the first thing to do
      setTimeout(() => {
        const target = a.enabled && !a.user ? loginRef.current : emailRef.current && emailRef.current.value ? epicRef.current : emailRef.current;
        target && target.focus();
      }, 30);
    })();
    return () => { live = false; };
  }, [pending]);

  useEffect(() => { setErr(''); }, [found.how, found.who, found.viaLink]);   // the answer changed: what was missing may not be any more

  const close = () => { const d = dialog.current; if (d && d.open) d.close(); else closeCheckout(); };
  const locked = auth.enabled && !auth.user;

  async function submit(e) {
    e.preventDefault();
    const em = email.trim(), ep = epic.trim();
    const miss = !emailRef.current.checkValidity() || !em ? [emailRef, t('Inserisci un’email valida.')]
      : ep.length < 3 ? [epicRef, t('Inserisci il tuo nome Epic Games.')]
      : !consent ? [null, t('Conferma di avere 18 anni o il consenso di un genitore, e di accettare i Termini.')]
      : !waiver ? [null, t('Conferma di voler iniziare subito e di sapere che il diritto di recesso termina a servizio completato.')] : null;
    if (miss) { setErr(miss[1]); miss[0] && miss[0].current.focus(); return; }
    setBusy(true); setErr('');
    const told = auth.enabled ? await found.answer() : {};      // without accounts there is no order to write it on
    if (told.miss) { setErr(told.miss[1]); setBusy(false); told.miss[0].current && told.miss[0].current.focus(); return; }
    try {
      const r = await fetch('/api/checkout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'aerial' },
        body: JSON.stringify({ order: pending.order, email: em, epic: ep, method: auth.paypal ? method : 'stripe', consent: true, lang, from: told.from, shown_cents: cents }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && auth.enabled) { setAuth(a => ({ ...a, user: null })); setBusy(false); return; }   // the session ended while the form was open
      if (r.status === 429) throw new Error(t('Troppi tentativi ravvicinati. Aspetta un minuto e riprova.'));
      if (!r.ok || !d.url) throw new Error(t.error(d.error));
      if (!auth.enabled) { try { localStorage.setItem('aerial-email', em); } catch (x) { /* private mode */ } }
      location.href = d.url;
    } catch (x) {
      setErr(x.message || t('Il pagamento non è disponibile in questo momento. Riprova tra poco.'));
      setBusy(false);
    }
  }

  return (
    <dialog className="checkout" id="checkout" ref={dialog} aria-labelledby="coTitle" data-lenis-prevent
      onClose={closeCheckout} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <form id="coForm" noValidate onSubmit={submit} className={locked ? 'locked' : undefined}>
        <div className="co-head"><h2 id="coTitle">{t('Conferma l’ordine')}</h2><button type="button" className="co-x" id="coClose" aria-label={t('Chiudi')} onClick={close}>×</button></div>
        <div className="co-sum"><p className="co-item" id="coItem">{label}</p><p className="co-price" id="coPrice">{price}</p>
          {found.deal ? <p className="co-deal">{t('Con lo sconto del {pct}% di {name}', found.deal)} <s>{money(list)}</s></p> : null}</div>
        <div className="co-gate" id="coGate">
          <p>{t.rich('<b>Per ordinare serve un account.</b> Così segui l’ordine, vedi quando un booster lo prende in carico e ritrovi tutto quando torni.', { b: (s, k) => <b key={k}>{s}</b> })}</p>
          <a className="btn btn-blue btn-lg" id="coLogin" ref={loginRef} href={`${href('/accedi')}?next=${back}`}>{t('Accedi')}</a>
          <a className="btn btn-line btn-lg" id="coSignup" href={`${href('/accedi')}?crea=1&next=${back}`}>{t('Crea un account')}</a>
          <p className="co-fine">{t('Il preventivo resta salvato: dopo l’accesso torni qui.')}</p>
        </div>
        <p className="co-who" id="coWho" hidden={!auth.user}>{t('Ordini sul tuo account:')} <b>{auth.user ? auth.user.display_name : ''}</b></p>
        <label className="co-f">Email
          <input type="email" name="email" id="coEmail" ref={emailRef} value={email} onChange={e => setEmail(e.target.value)} readOnly={!!auth.user}
            autoComplete="email" inputMode="email" enterKeyHint="next" spellCheck="false" required placeholder={t('nome@esempio.it')} />
        </label>
        <label className="co-f">{t('Nome Epic Games')}
          <input type="text" name="epic" id="coEpic" ref={epicRef} value={epic} onChange={e => setEpic(e.target.value)}
            autoComplete="nickname" enterKeyHint="go" spellCheck="false" autoCapitalize="none" required minLength={3} maxLength={32} placeholder={t('Il nome che vedi in gioco…')} />
          <small>{t('Solo il nome visibile. Qui non ti chiediamo mai la password.')}</small>
        </label>
        {auth.enabled ? <FoundUs f={found} /> : null}
        {auth.paypal ? (
          <fieldset className="co-pay">
            <legend>{t('Come paghi')}</legend>
            <label className="co-m"><input type="radio" name="method" value="stripe" checked={method === 'stripe'} onChange={() => setMethod('stripe')} /><span><b>{t('Carta, Apple Pay o Google Pay')}</b><small>{t('Anche prepagate, come PostePay o Revolut.')}</small></span></label>
            <label className="co-m"><input type="radio" name="method" value="paypal" checked={method === 'paypal'} onChange={() => setMethod('paypal')} /><span><b>PayPal</b><small>{t('Pagamento protetto per beni e servizi.')}</small></span></label>
          </fieldset>
        ) : null}
        <label className="co-c"><input className="tick" type="checkbox" name="consent" id="coConsent" checked={consent} onChange={e => setConsent(e.target.checked)} required /><span>{t.rich('Ho almeno 18 anni, oppure un genitore o tutore ha approvato questo acquisto. Accetto i <a>Termini</a> e ho letto l’<p>Informativa privacy</p>.', {
          a: (s, k) => <a key={k} href={href('/termini')} target="_blank" rel="noopener">{s}</a>,
          p: (s, k) => <a key={k} href={href('/privacy')} target="_blank" rel="noopener">{s}</a>,
        })}</span></label>
        <label className="co-c"><input className="tick" type="checkbox" name="waiver" id="coWaiver" checked={waiver} onChange={e => setWaiver(e.target.checked)} required /><span>{t('Chiedo che il servizio inizi subito. So che, a servizio completamente eseguito, perdo il diritto di recesso.')}</span></label>
        <p className="co-err" id="coErr" role="alert">{err}</p>
        <button className="btn btn-blue btn-lg co-go" type="submit" id="coGo" disabled={busy}><Swap>{busy ? t('Ti porto al pagamento…') : t('Continua al pagamento · {price}', { price })}</Swap></button>
        <p className="co-fine">{auth.paypal ? t('Paghi sulla pagina sicura di Stripe o PayPal.') : t('Paghi con carta, Apple Pay o Google Pay sulla pagina sicura di Stripe.')} {t('Se non troviamo un booster o un coach ti rimborsiamo tutto; se non arriviamo all’obiettivo, la parte che manca.')}</p>
      </form>
    </dialog>
  );
}
