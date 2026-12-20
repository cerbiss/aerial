'use client';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, safeNext } from '@/lib/client.js';
import { FormError } from './ui.js';

// Login, sign-up, password recovery, and the pages the links in our emails come back to
// (confirm the account, choose a new password: the tokens arrive in the URL fragment).

// Submit handling shared by the four forms: no double submit, the button label changes while it
// works, and whatever the task throws becomes the message under the form.
function useSubmit(task) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(ev) {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget);   // read before the first await
    setError('');
    setBusy(true);
    try { await task(data); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return { error, busy, submit };
}

const authPost = body => api('/api/auth', { method: 'POST', body });
const emailProps = { type: 'email', inputMode: 'email', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

function LoginForm({ hidden, emailRef, onRecover, onDone }) {
  const { error, busy, submit } = useSubmit(async data => {
    await authPost({ action: 'login', email: data.get('email'), password: data.get('password') });
    onDone();
  });
  return (
    <form hidden={hidden} onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>Email</span><input ref={emailRef} name="email" {...emailProps} autoComplete="username" enterKeyHint="next" required /></label>
      <label className="f"><span>Password</span><input name="password" type="password" autoComplete="current-password" enterKeyHint="go" required /></label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}>{busy ? 'Accedo…' : 'Accedi'}</button>
      <p className="small form-foot"><button type="button" className="linklike" onClick={onRecover}>Password dimenticata?</button></p>
    </form>
  );
}

function SignupForm({ hidden, nameRef, onDone, onConfirm }) {
  const { error, busy, submit } = useSubmit(async data => {
    if (!data.get('consent')) throw new Error('Conferma di avere 18 anni, oppure il consenso di un genitore o tutore.');
    const d = await authPost({ action: 'signup', email: data.get('email'), password: data.get('password'), display_name: data.get('name'), consent: true });
    if (d.signedIn) onDone(); else onConfirm();
  });
  return (
    <form hidden={hidden} onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>Nome</span><input ref={nameRef} name="name" type="text" autoComplete="nickname" enterKeyHint="next" maxLength={40} placeholder="Come ti chiami (anche un nick)" /></label>
      <label className="f"><span>Email</span><input name="email" {...emailProps} autoComplete="username" enterKeyHint="next" required /></label>
      <label className="f"><span>Password</span><input name="password" type="password" autoComplete="new-password" enterKeyHint="next" minLength={8} maxLength={72} required /><small>Almeno 8 caratteri.</small></label>
      <label className="check">
        <input name="consent" type="checkbox" required />
        <span>Ho almeno 18 anni, oppure ho il consenso di un genitore o tutore. Accetto i <a href="/termini">Termini</a> e ho letto l’<a href="/privacy">Informativa privacy</a>. Usiamo la tua email solo per l’account e gli ordini.</span>
      </label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}>{busy ? 'Creo l’account…' : 'Crea account'}</button>
    </form>
  );
}

function RecoverForm({ emailRef, onBack }) {
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async data => {
    setSent(false);
    await authPost({ action: 'recover', email: data.get('email') });
    setSent(true);
  });
  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      {sent && <div className="msg ok" role="status">Se esiste un account con questa email, il link è in arrivo.</div>}
      <label className="f"><span>Email</span><input ref={emailRef} name="email" {...emailProps} autoComplete="email" enterKeyHint="send" required /></label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}>{busy ? 'Invio…' : 'Invia il link'}</button>
      <p className="small form-foot"><button type="button" className="linklike" onClick={onBack}>Torna all’accesso</button></p>
    </form>
  );
}

function ResetForm({ passRef, tokens, onDone }) {
  const { error, busy, submit } = useSubmit(async data => {
    await authPost({ action: 'reset', password: data.get('password'), ...tokens.current });
    onDone();
  });
  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>Nuova password</span><input ref={passRef} name="password" type="password" autoComplete="new-password" enterKeyHint="go" minLength={8} maxLength={72} required /><small>Almeno 8 caratteri.</small></label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}>{busy ? 'Salvo…' : 'Salva e accedi'}</button>
    </form>
  );
}

export default function LoginClient() {
  const query = useSearchParams();
  const next = safeNext(query.get('next'));
  const wantsSignup = query.get('crea') === '1';

  const [view, setView] = useState('main');          // main | confirm | recover | reset
  const [tab, setTab] = useState(wantsSignup ? 'signup' : 'login');
  const [notice, setNotice] = useState('');

  const loginEmail = useRef(null);
  const signupName = useRef(null);
  const recoverEmail = useRef(null);
  const newPass = useRef(null);
  const [focusOn, setFocusOn] = useState(wantsSignup ? 'signup' : null);   // which form's first field to focus
  const tokens = useRef({});                                  // from the link in an email
  const started = useRef(false);

  // Runs after the render that shows the form, so the field is no longer hidden when it is focused.
  useEffect(() => {
    const field = { login: loginEmail, signup: signupName, recover: recoverEmail, reset: newPass }[focusOn];
    if (field && field.current) field.current.focus();
  }, [focusOn]);

  const done = () => location.replace(next);
  const showTab = which => { setTab(which); setFocusOn(which); };
  const toRecover = () => {
    if (recoverEmail.current && loginEmail.current) recoverEmail.current.value = loginEmail.current.value;
    setView('recover'); setFocusOn('recover');
  };
  const toLogin = () => { setView('main'); showTab('login'); };

  // Coming back from a link in an email, or arriving already signed in. Runs once: a second run
  // (React's development double-mount) would find the fragment gone and the tokens spent.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const frag = new URLSearchParams(location.hash.replace(/^#/, ''));
      const t = { access_token: frag.get('access_token'), refresh_token: frag.get('refresh_token'), expires_in: Number(frag.get('expires_in')) || 3600 };
      const linkType = frag.get('type');
      tokens.current = t;
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);   // tokens must not stay in the address bar

      if (frag.get('error_description')) {
        setNotice('Il link non è valido o è scaduto: ' + (linkType === 'recovery' || query.get('reset') ? 'richiedi un nuovo link dalla pagina “Password dimenticata”.' : 'prova ad accedere, oppure crea di nuovo l’account.'));
        return;
      }
      if (t.access_token && t.refresh_token) {
        if (linkType === 'recovery') { setView('reset'); setFocusOn('reset'); return; }
        try { await authPost({ action: 'session', ...t }); done(); return; }
        catch (e) { setNotice(e.message); }
      }
      if (query.get('confermato') === '1') setNotice('Email confermata. Accedi con la tua password.');
      try {
        const d = await api('/api/auth');
        if (d.user) return done();
        if (d.enabled === false) setNotice('Gli account non sono ancora attivi su questo sito.');
      } catch (e) { /* show the form */ }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="wrap narrow">
      <div className="card">
        {notice && <div className="msg info" role="status">{notice}</div>}

        <section hidden={view !== 'main'}>
          <h1>Accedi</h1>
          <p className="muted">Con un account segui i tuoi ordini e vedi quando un booster li prende in carico.</p>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'login'} onClick={() => showTab('login')}>Accedi</button>
            <button type="button" role="tab" aria-selected={tab === 'signup'} onClick={() => showTab('signup')}>Crea account</button>
          </div>
          <LoginForm hidden={tab !== 'login'} emailRef={loginEmail} onRecover={toRecover} onDone={done} />
          <SignupForm hidden={tab !== 'signup'} nameRef={signupName} onDone={done} onConfirm={() => setView('confirm')} />
        </section>

        <section hidden={view !== 'confirm'}>
          <h1>Controlla la tua email</h1>
          <p className="muted">Ti abbiamo scritto un link per confermare l’account. Aprilo e torna qui: dopo la conferma sei già dentro.</p>
          <p className="small muted">Non lo trovi? Guarda anche nello spam.</p>
        </section>

        <section hidden={view !== 'recover'}>
          <h1>Recupera la password</h1>
          <p className="muted">Scrivi l’email dell’account: ti mandiamo un link per sceglierne una nuova.</p>
          <RecoverForm emailRef={recoverEmail} onBack={toLogin} />
        </section>

        <section hidden={view !== 'reset'}>
          <h1>Scegli una nuova password</h1>
          <ResetForm passRef={newPass} tokens={tokens} onDone={done} />
        </section>
      </div>
      <p className="small muted back-link"><a href="/">← Torna al sito</a></p>
    </main>
  );
}
