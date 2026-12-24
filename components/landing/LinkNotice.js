'use client';
import { useState } from 'react';
import { rememberLink } from '../../lib/session.js';
import { useLang } from '../LangProvider.js';
import { useLanding } from './LandingProvider.js';

// For whoever has just come from a streamer's link: the discount on the first order is on, shall we remember it for 30
// days? It takes the place of the floating quote until there is an answer. Both answers look the same on purpose, and
// saying nothing counts as a no: the discount then lasts for this visit.
export default function LinkNotice() {
  const { deal, linkAnswered } = useLanding();
  const { t, href } = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!deal || !deal.ask) return null;

  async function answer(yes) {
    setBusy(true); setError('');
    try { await rememberLink(yes); } catch (e) {
      if (yes) { setError(e.message); setBusy(false); return; }      // a "no" that did not arrive changes nothing
    }
    linkAnswered();
  }

  return (
    <section className="link-note" aria-label={t('Sconto dello streamer')}>
      <div>
        <p><b>{t('Sconto {name} del {pct}% sul primo ordine.', deal)}</b> {t('Lo ricordiamo per 30 giorni?')}</p>
        <small>{t.rich('Con Sì usiamo un cookie, con No vale solo per questa visita. <a>Privacy</a>', { a: (s, k) => <a key={k} href={href('/privacy')}>{s}</a> })}</small>
        {error ? <small className="no" role="alert">{t.error(error)}</small> : null}
      </div>
      <div className="link-note-do">
        <button type="button" className="btn btn-line" disabled={busy} onClick={() => answer(false)}>{t('No')}</button>
        <button type="button" className="btn btn-line" disabled={busy} onClick={() => answer(true)}>{t('Sì')}</button>
      </div>
    </section>
  );
}
