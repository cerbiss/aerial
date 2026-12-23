'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { useLang } from '@/components/LangProvider.js';
import { api } from '@/lib/client.js';

// The steps an order moves through once it is paid, for the two people doing them. The booster says when the work
// starts and when it is done; the customer has the last word. Nobody here touches money: refunds are the admin's.
function useStep(o, refresh) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const step = async (action, done, extra) => {
    setBusy(true);
    try {
      await api('/api/account', { method: 'POST', body: { action, order_id: o.id, ...extra } });
      toast(done);
      await refresh({ quiet: true });
      setBusy(false);
      return true;
    } catch (e) { toast(t.error(e.message), true); setBusy(false); return false; }
  };
  return { busy, step };
}

export function BoosterSteps({ o, refresh }) {
  const { t } = useLang();
  const { busy, step } = useStep(o, refresh);
  const finish = () => {
    if (confirm(t('Dire al cliente che l’ordine #{n} è finito? Gli chiediamo di confermarlo.', { n: o.number }))) step('deliver', t('Fatto: ora tocca al cliente confermare.'));
  };
  if (o.status === 'assigned') return <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={() => step('start', t('Il cliente ora vede che hai iniziato.'))}>{t('Ho iniziato')}</button>;
  if (o.status === 'active') return <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={finish}>{t('Ho finito')}</button>;
  return null;
}

// Shown while an order waits for the customer's word. It closes by itself on `auto_close_at`.
export function CustomerSteps({ o, coaching, refresh }) {
  const { t, when } = useLang();
  const { busy, step } = useStep(o, refresh);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const field = useRef(null);
  const close = () => step('confirm', t('Grazie! Ordine completato.'));

  if (o.status === 'active') {
    return (
      <p className="confirm-early small muted">
        {t('È già tutto fatto?')}{' '}
        <button type="button" className="linklike" disabled={busy} onClick={() => { if (confirm(t('Segnare l’ordine #{n} come completato? Fallo solo se hai avuto tutto.', { n: o.number }))) close(); }}>{t('Segna come completato')}</button>
      </p>
    );
  }
  if (o.status !== 'delivered') return null;
  return (
    <div className="confirm">
      <p><b>{coaching ? t('Il coach dice che ha finito. È tutto a posto?') : t('Il booster dice che ha finito. È tutto a posto?')}</b></p>
      {asking ? (
        <form onSubmit={async e => { e.preventDefault(); if (await step('reopen', t('Riaperto: il messaggio è nella chat dell’ordine.'), { reason })) setAsking(false); }}>
          <label className="f"><span>{t('Che cosa manca?')}</span>
            <textarea ref={field} value={reason} onChange={e => setReason(e.target.value)} rows={3} minLength={5} maxLength={500} required autoFocus />
            <small>{t('Lo leggono il booster e l’admin.')}</small>
          </label>
          <div className="btns">
            <button type="submit" className="btn btn-sm btn-blue" disabled={busy || reason.trim().length < 5}>{t('Invia')}</button>
            <button type="button" className="btn btn-sm" onClick={() => setAsking(false)}>{t('Indietro')}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="btns">
            <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={close}>{t('Sì, è completato')}</button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setAsking(true)}>{t('Non ancora')}</button>
          </div>
          {o.auto_close_at ? <p className="small muted">{t('Se non rispondi si chiude da solo il {date}.', { date: when(o.auto_close_at) })}</p> : null}
        </>
      )}
    </div>
  );
}
