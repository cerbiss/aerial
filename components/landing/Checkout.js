'use client';
import { useEffect, useRef, useState } from 'react';
import { getSession } from '../../lib/session.js';
import { useLanding } from './LandingProvider.js';

const BACK = encodeURIComponent('/#price');

// The order dialog: summary → email and Epic name → Stripe or PayPal. The server re-prices everything, so the
// numbers shown here are only a preview. With accounts switched on, a visitor who is not signed in sees the
// sign-in gate instead of the form (and the quote stays saved while they sign in).
export default function Checkout() {
  const { pending, closeCheckout } = useLanding();
  const dialog = useRef(null), emailRef = useRef(null), epicRef = useRef(null), loginRef = useRef(null);
  const [auth, setAuth] = useState({ enabled: false, user: null });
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
      if (d && !d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
      // focus lands on the first thing to do
      setTimeout(() => {
        const target = a.enabled && !a.user ? loginRef.current : emailRef.current && emailRef.current.value ? epicRef.current : emailRef.current;
        target && target.focus();
      }, 30);
    })();
    return () => { live = false; };
  }, [pending]);

  const close = () => { const d = dialog.current; if (d && d.open) d.close(); else closeCheckout(); };
  const locked = auth.enabled && !auth.user;

  async function submit(e) {
    e.preventDefault();
    const em = email.trim(), ep = epic.trim();
    const miss = !emailRef.current.checkValidity() || !em ? [emailRef, 'Inserisci un’email valida.']
      : ep.length < 3 ? [epicRef, 'Inserisci il tuo nome Epic Games.']
      : !consent ? [null, 'Conferma di avere 18 anni o il consenso di un genitore, e di accettare i Termini.']
      : !waiver ? [null, 'Conferma di voler iniziare subito e di sapere che il diritto di recesso termina a servizio completato.'] : null;
    if (miss) { setErr(miss[1]); miss[0] && miss[0].current.focus(); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/checkout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'aerial' },
        body: JSON.stringify({ order: pending.order, email: em, epic: ep, method, consent: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 && auth.enabled) { setAuth({ enabled: true, user: null }); setBusy(false); return; }   // the session ended while the form was open
      if (r.status === 429) throw new Error('Troppi tentativi ravvicinati. Aspetta un minuto e riprova.');
      if (!r.ok || !d.url) throw new Error(d.error || '');
      if (!auth.enabled) { try { localStorage.setItem('aerial-email', em); } catch (x) { /* private mode */ } }
      location.href = d.url;
    } catch (x) {
      setErr(x.message || 'Il pagamento non è disponibile in questo momento. Riprova tra poco.');
      setBusy(false);
    }
  }

  const price = pending ? pending.price : '';
  return (
    <dialog className="checkout" id="checkout" ref={dialog} aria-labelledby="coTitle" data-lenis-prevent
      onClose={closeCheckout} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <form id="coForm" noValidate onSubmit={submit} className={locked ? 'locked' : undefined}>
        <div className="co-head"><h2 id="coTitle">Conferma l’ordine</h2><button type="button" className="co-x" id="coClose" aria-label="Chiudi" onClick={close}>×</button></div>
        <div className="co-sum"><p className="co-item" id="coItem">{pending ? pending.label : ''}</p><p className="co-price" id="coPrice">{price}</p></div>
        <div className="co-gate" id="coGate">
          <p><b>Per ordinare serve un account.</b> Così segui l’ordine, vedi quando un booster lo prende in carico e ritrovi tutto quando torni.</p>
          <a className="btn btn-blue btn-lg" id="coLogin" ref={loginRef} href={`/accedi?next=${BACK}`}>Accedi</a>
          <a className="btn btn-line btn-lg" id="coSignup" href={`/accedi?crea=1&next=${BACK}`}>Crea un account</a>
          <p className="co-fine">Il preventivo resta salvato: dopo l’accesso torni qui.</p>
        </div>
        <p className="co-who" id="coWho" hidden={!auth.user}>Ordini sul tuo account: <b>{auth.user ? auth.user.display_name : ''}</b></p>
        <label className="co-f">Email
          <input type="email" name="email" id="coEmail" ref={emailRef} value={email} onChange={e => setEmail(e.target.value)} readOnly={!!auth.user}
            autoComplete="email" inputMode="email" enterKeyHint="next" spellCheck="false" required placeholder="nome@esempio.it" />
        </label>
        <label className="co-f">Nome Epic Games
          <input type="text" name="epic" id="coEpic" ref={epicRef} value={epic} onChange={e => setEpic(e.target.value)}
            autoComplete="nickname" enterKeyHint="go" spellCheck="false" autoCapitalize="none" required minLength={3} maxLength={32} placeholder="Il nome che vedi in gioco…" />
          <small>Solo il nome visibile. Qui non ti chiediamo mai la password.</small>
        </label>
        <fieldset className="co-pay">
          <legend>Come paghi</legend>
          <label className="co-m"><input type="radio" name="method" value="stripe" checked={method === 'stripe'} onChange={() => setMethod('stripe')} /><span><b>Carta, Apple Pay o Google Pay</b><small>Anche prepagate per ragazzi, come PostePay o Revolut {'<'}18.</small></span></label>
          <label className="co-m"><input type="radio" name="method" value="paypal" checked={method === 'paypal'} onChange={() => setMethod('paypal')} /><span><b>PayPal</b><small>Pagamento protetto per beni e servizi.</small></span></label>
        </fieldset>
        <label className="co-c"><input type="checkbox" name="consent" id="coConsent" checked={consent} onChange={e => setConsent(e.target.checked)} required /><span>Ho almeno 18 anni, oppure un genitore o tutore ha approvato questo acquisto. Accetto i <a href="/termini" target="_blank" rel="noopener">Termini</a> e ho letto l’<a href="/privacy" target="_blank" rel="noopener">Informativa privacy</a>.</span></label>
        <label className="co-c"><input type="checkbox" name="waiver" id="coWaiver" checked={waiver} onChange={e => setWaiver(e.target.checked)} required /><span>Chiedo che il servizio inizi subito. So che, a servizio completamente eseguito, perdo il diritto di recesso.</span></label>
        <p className="co-err" id="coErr" role="alert">{err}</p>
        <button className="btn btn-blue btn-lg co-go" type="submit" id="coGo" disabled={busy}>{busy ? 'Ti porto al pagamento…' : `Continua al pagamento · ${price}`}</button>
        <p className="co-fine">Paghi sulla pagina sicura di Stripe o PayPal. Ora l’importo viene solo bloccato: lo addebitiamo quando un booster o un coach accetta l’ordine. Se nessuno accetta, il blocco si annulla.</p>
      </form>
    </dialog>
  );
}
