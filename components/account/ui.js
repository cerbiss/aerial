'use client';
// Small pieces shared by the account pages. Text from the server is always rendered by React as text.
import { useState } from 'react';
import { STATUS_CUSTOMER } from '@/lib/client.js';
import { msg } from '@/lib/i18n.js';
import { useLang } from '@/components/LangProvider.js';

export function Badge({ status, labels = STATUS_CUSTOMER }) {
  const { t } = useLang();
  return <span className={'badge st-' + status}>{t(labels[status] || status)}</span>;
}

// How far a customer's order has come: four bars that fill up, in the colours of the rank ladder on the home page.
const STAGES = {
  boost: [msg('Pagamento bloccato'), msg('Booster assegnato'), msg('In corso'), msg('Completato')],
  coaching: [msg('Pagamento bloccato'), msg('Coach assegnato'), msg('In corso'), msg('Completato')],
};
const REACHED = { authorized: 1, assigned: 2, capturing: 2, active: 3, completed: 4 };
const NEXT = {
  boost: {
    authorized: msg('Stiamo cercando il booster giusto. Non ti è stato ancora addebitato nulla.'),
    assigned: msg('Il tuo booster è pronto: appena parte, l’importo bloccato viene addebitato.'),
    active: msg('Il booster è al lavoro sul tuo ordine.'),
  },
  coaching: {
    authorized: msg('Stiamo cercando il coach giusto. Non ti è stato ancora addebitato nulla.'),
    assigned: msg('Il tuo coach è pronto: accordatevi in chat sull’orario. L’importo bloccato viene addebitato quando si parte.'),
    active: msg('Il coach ti segue: in chat fissate gli orari delle sessioni.'),
  },
};
export function Progress({ status, kind = 'boost' }) {
  const { t } = useLang();
  const n = REACHED[status];
  if (!n) return null;
  const next = NEXT[kind][status === 'capturing' ? 'assigned' : status];
  return (
    <div className="prog">
      <ol aria-label={t('Avanzamento dell’ordine')}>
        {STAGES[kind].map((s, i) => <li key={s} className={i < n ? 'done' : ''} aria-current={i === n - 1 ? 'step' : undefined}><span>{t(s)}</span></li>)}
      </ol>
      {next ? <p className="small muted">{t(next)}</p> : null}
    </div>
  );
}

// Two or more views in one place, with a pill that slides to the one that is showing.
export function Tabs({ value, onChange, items, panel }) {
  const { t } = useLang();
  const at = items.findIndex(([key]) => key === value);
  const arrows = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const n = (at + step + items.length) % items.length;
    onChange(items[n][0], true);
    e.currentTarget.querySelectorAll('button')[n].focus();
  };
  return (
    <div className="tabs" role="tablist" onKeyDown={arrows} style={{ '--n': items.length, '--at': at }}>
      <i aria-hidden="true" />
      {items.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={key === value} aria-controls={panel} tabIndex={key === value ? 0 : -1} onClick={() => onChange(key)}>{t(label)}</button>)}
    </div>
  );
}

// A password field that can be read back before it is sent.
export function PasswordField({ label, hint, inputRef, ...props }) {
  const { t } = useLang();
  const [seen, setSeen] = useState(false);
  return (
    <label className="f">
      <span>{t(label)}</span>
      <span className="pass">
        <input ref={inputRef} name="password" type={seen ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label={t(label)} required {...props} />
        <button type="button" className={'eye' + (seen ? ' on' : '')} aria-label={t(seen ? 'Nascondi la password' : 'Mostra la password')} onClick={() => setSeen(v => !v)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /><path className="slash" d="M4 4l16 16" /></svg>
        </button>
      </span>
      {hint ? <small>{t(hint)}</small> : null}
    </label>
  );
}

// The message under a form. It exists only while there is a message, so the CSS shake plays each time one appears.
export function FormError({ children }) {
  const { t } = useLang();
  return children ? <div className="msg err" role="alert">{t.error(children)}</div> : null;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

// A fetch that failed: what the server said, and a button that asks again.
export function LoadError({ error, onRetry }) {
  const { t } = useLang();
  return (
    <div className="empty loaderr" role="alert">
      <p>{t.error((error && error.message) || 'Qualcosa è andato storto. Riprova.')}</p>
      <button type="button" className="btn btn-sm" onClick={onRetry}>{t('Riprova')}</button>
    </div>
  );
}

// Grey placeholders with the shape of what is coming, so the page does not jump when it arrives.
export function OrderSkeletons({ count = 2 }) {
  const { t } = useLang();
  return (
    <>
      <p className="sr-only" role="status">{t('Caricamento…')}</p>
      {Array.from({ length: count }, (_, i) => (
        <div className="order skel-order" key={i} aria-hidden="true">
          <span className="skel skel-70" />
          <span className="skel skel-45" />
          <span className="skel" />
        </div>
      ))}
    </>
  );
}

export function FieldSkeletons({ count = 2 }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, i) => <span className="skel skel-field" key={i} />)}
    </div>
  );
}
