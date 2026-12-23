'use client';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, safeNext } from '@/lib/client.js';
import { msg } from '@/lib/i18n.js';
import { emailLink } from '@/lib/link.js';
import { useLang } from '@/components/LangProvider.js';
import Swap from '@/components/Swap.js';
import { FormError, PasswordField, Tabs } from './ui.js';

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
  const { t } = useLang();
  const { error, busy, submit } = useSubmit(async data => {
    await authPost({ action: 'login', email: data.get('email'), password: data.get('password') });
    onDone();
  });
  return (
    <form hidden={hidden} onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>Email</span><input ref={emailRef} name="email" {...emailProps} autoComplete="username" enterKeyHint="next" required /></label>
      <PasswordField label={msg('Password')} autoComplete="current-password" enterKeyHint="go" />
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}><Swap>{busy ? t('Accedo…') : t('Accedi')}</Swap></button>
      <p className="small form-foot"><button type="button" className="linklike" onClick={onRecover}>{t('Password dimenticata?')}</button></p>
    </form>
  );
}

function SignupForm({ hidden, nameRef, onDone, onConfirm }) {
  const { t, lang, href } = useLang();
  const { error, busy, submit } = useSubmit(async data => {
    if (!data.get('consent')) throw new Error(msg('Conferma di avere 18 anni, oppure il consenso di un genitore o tutore.'));
    const d = await authPost({ action: 'signup', email: data.get('email'), password: data.get('password'), display_name: data.get('name'), consent: true, lang });
    if (d.signedIn) onDone(); else onConfirm();
  });
  return (
    <form hidden={hidden} onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>{t('Nome')}</span><input ref={nameRef} name="name" type="text" autoComplete="nickname" enterKeyHint="next" maxLength={40} placeholder={t('Come ti chiami (anche un nick)')} /></label>
      <label className="f"><span>Email</span><input name="email" {...emailProps} autoComplete="username" enterKeyHint="next" required /></label>
      <PasswordField label={msg('Password')} hint={msg('Almeno 8 caratteri.')} autoComplete="new-password" enterKeyHint="next" minLength={8} maxLength={72} />
      <label className="check">
        <input className="tick" name="consent" type="checkbox" required />
        <span>{t.rich('Ho almeno 18 anni, oppure ho il consenso di un genitore o tutore. Accetto i <a>Termini</a> e ho letto l’<p>Informativa privacy</p>. Usiamo la tua email solo per l’account e gli ordini.', {
          a: (s, k) => <a key={k} href={href('/termini')} target="_blank" rel="noopener">{s}</a>,
          p: (s, k) => <a key={k} href={href('/privacy')} target="_blank" rel="noopener">{s}</a>,
        })}</span>
      </label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}><Swap>{busy ? t('Creo l’account…') : t('Crea account')}</Swap></button>
    </form>
  );
}

function RecoverForm({ emailRef, onBack }) {
  const { t, lang } = useLang();
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async data => {
    setSent(false);
    await authPost({ action: 'recover', email: data.get('email'), lang });
    setSent(true);
  });
  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      {sent && <div className="msg ok" role="status">{t('Se esiste un account con questa email, il link è in arrivo.')}</div>}
      <label className="f"><span>Email</span><input ref={emailRef} name="email" {...emailProps} autoComplete="email" enterKeyHint="send" required /></label>
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}><Swap>{busy ? t('Invio…') : t('Invia il link')}</Swap></button>
      <p className="small form-foot"><button type="button" className="linklike" onClick={onBack}>{t('Torna all’accesso')}</button></p>
    </form>
  );
}

function ResetForm({ passRef, tokens, onDone }) {
  const { t } = useLang();
  const { error, busy, submit } = useSubmit(async data => {
    await authPost({ action: 'reset', password: data.get('password'), ...tokens.current });
    onDone();
  });
  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <PasswordField inputRef={passRef} label={msg('Nuova password')} hint={msg('Almeno 8 caratteri.')} autoComplete="new-password" enterKeyHint="go" minLength={8} maxLength={72} />
      <button className="btn btn-blue btn-block" type="submit" disabled={busy}><Swap>{busy ? t('Salvo…') : t('Salva e accedi')}</Swap></button>
    </form>
  );
}

export default function LoginClient() {
  const query = useSearchParams();
  const { t, href } = useLang();
  // where to go after signing in, in the language of this page even if it was asked for in the other one
  const next = href(safeNext(query.get('next')).replace(/^\/en(?=[/#?]|$)/, '').replace(/^(?!\/)/, '/'));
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
  const showTab = (which, byArrow) => { setTab(which); setFocusOn(byArrow ? null : which); };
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
      const { hash } = location;
      const frag = new URLSearchParams(hash.replace(/^#/, ''));
      const t = { access_token: frag.get('access_token'), refresh_token: frag.get('refresh_token'), expires_in: Number(frag.get('expires_in')) || 3600 };
      const linkType = frag.get('type');
      tokens.current = t;
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);   // tokens must not stay in the address bar

      if (frag.get('error_description')) {
        setNotice(linkType === 'recovery' || query.get('reset') ? msg('Il link non è valido o è scaduto. Chiedine uno nuovo da “Password dimenticata?”.') : msg('Il link non è valido o è scaduto. Prova ad accedere, oppure crea di nuovo l’account.'));
        return;
      }
      if (t.access_token && t.refresh_token) {
        if (linkType === 'recovery') { emailLink.hash = hash; setView('reset'); setFocusOn('reset'); return; }
        try { await authPost({ action: 'session', ...t }); done(); return; }
        catch (e) { setNotice(e.message); }
      }
      if (query.get('confermato') === '1') setNotice(msg('Email confermata. Accedi con la tua password.'));
      try {
        const d = await api('/api/auth');
        if (d.user) return done();
        if (d.enabled === false) setNotice(msg('Gli account non sono ancora attivi su questo sito.'));
      } catch (e) { /* show the form */ }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="wrap narrow">
      <div className="card">
        {notice && <div className="msg info" role="status">{t.error(notice)}</div>}

        <section hidden={view !== 'main'}>
          <h1>{tab === 'signup' ? t('Crea il tuo account') : t('Accedi')}</h1>
          <p className="muted">{t('Con un account segui i tuoi ordini e vedi quando un booster li prende in carico.')}</p>
          <Tabs value={tab} onChange={showTab} items={[['login', msg('Accedi')], ['signup', msg('Crea account')]]} panel="sign-in" />
          <div className={'slide ' + tab} role="tabpanel" id="sign-in">
          <LoginForm hidden={tab !== 'login'} emailRef={loginEmail} onRecover={toRecover} onDone={done} />
          <SignupForm hidden={tab !== 'signup'} nameRef={signupName} onDone={done} onConfirm={() => setView('confirm')} />
          </div>
        </section>

        <section hidden={view !== 'confirm'}>
          <h1>{t('Controlla la tua email')}</h1>
          <p className="muted">{t('Ti abbiamo scritto un link per confermare l’account. Aprilo e torna qui: dopo la conferma sei già dentro.')}</p>
          <p className="small muted">{t('Non lo trovi? Guarda anche nello spam.')}</p>
        </section>

        <section hidden={view !== 'recover'}>
          <h1>{t('Recupera la password')}</h1>
          <p className="muted">{t('Scrivi l’email dell’account: ti mandiamo un link per sceglierne una nuova.')}</p>
          <RecoverForm emailRef={recoverEmail} onBack={toLogin} />
        </section>

        <section hidden={view !== 'reset'}>
          <h1>{t('Scegli una nuova password')}</h1>
          <ResetForm passRef={newPass} tokens={tokens} onDone={done} />
        </section>
      </div>
      <p className="small muted back-link"><a href={href('/')}>{t('Torna al sito')}</a></p>
    </main>
  );
}
