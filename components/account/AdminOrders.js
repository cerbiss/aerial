'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { STATUS_ADMIN } from '@/lib/client.js';
import { msg, orderTitle } from '@/lib/i18n.js';
import { useLang } from '@/components/LangProvider.js';
import { get, post } from './adminApi.js';
import { Chat, ChatButton, useChat } from './Chat.js';
import { Badge, Empty, LoadError, OrderSkeletons } from './ui.js';
import { useDebounced, useFresh, useLoad } from './useLoad.js';

const FILTERS = [
  { key: 'authorized', label: msg('Da assegnare'), st: ['authorized'], hot: true },
  { key: 'assigned', label: msg('Da incassare'), st: ['assigned'] },
  { key: 'active', label: msg('In corso'), st: ['capturing', 'active'] },
  { key: 'completed', label: msg('Completati'), st: ['completed'] },
  { key: 'canceled', label: msg('Annullati'), st: ['canceled'] },
  { key: 'pending', label: msg('Non pagati'), st: ['pending'] },
  { key: 'all', label: msg('Tutti'), st: [] },
];

function countFor(f, counts) {
  if (!counts) return null;
  return f.key === 'all' ? Object.values(counts).reduce((a, b) => a + b, 0) : f.st.reduce((a, s) => a + (counts[s] || 0), 0);
}

// What happened to one order. Loaded the first time it is opened.
const WHO = { sistema: msg('sistema'), utente: msg('utente') };
const EVENT_LABEL = {
  created: msg('Ordine creato'), authorized: msg('Pagamento bloccato dal cliente'), assigned: msg('Assegnato a {booster}'),
  captured: msg('Importo incassato'), capture_failed: msg('Incasso fallito: {error}'), canceled: msg('Annullato'),
  cancel_failed: msg('Rilascio del blocco fallito: {error}'), completed: msg('Segnato come completato'),
};

function useHistory(orderId) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const load = useLoad(() => get({ view: 'history', order_id: orderId }), [orderId], asked);
  return { open, load, toggle: () => { setOpen(o => !o); setAsked(true); } };
}

function History({ open, load }) {
  const { t, when } = useLang();
  if (!open) return null;
  let rows;
  if (load.error) {
    rows = <li>{t.error(load.error.message)} <button type="button" className="linklike" onClick={load.reload}>{t('Riprova')}</button></li>;
  } else if (!load.data) {
    rows = <li role="status">{t('Caricamento…')}</li>;
  } else if (!load.data.events.length) {
    rows = <li>{t('Nessun evento.')}</li>;
  } else {
    rows = load.data.events.map((e, i) => <li key={i}>{when(e.created_at)}: <b>{t(EVENT_LABEL[e.type] || e.type, { booster: '?', error: '', ...e.data })}</b> ({t(WHO[e.actor] || e.actor)})</li>);
  }
  return <ul className="hist">{rows}</ul>;
}

function OrderCard({ o, boosters, busy, run, refresh }) {
  const { t, money, when } = useLang();
  const [boosterId, setBoosterId] = useState(o.booster_id || '');
  const history = useHistory(o.id);
  const chat = useChat(o.unread, refresh);
  const coaching = o.kind === 'coaching';
  const price = money(o.amount_cents);

  const assign = () => {
    if (!boosterId) return toast(t('Scegli prima un booster.'), true);
    run({ action: 'assign', order_id: o.id, booster_id: boosterId }, coaching ? t('Coach assegnato all’ordine #{n}.', { n: o.number }) : t('Booster assegnato all’ordine #{n}.', { n: o.number }));
  };
  const capture = () => {
    if (!confirm(t('Incassare {price} da {who}? Booster: {booster}. L’addebito è definitivo.', { price, who: o.customer ? o.customer.email : '?', booster: o.booster ? o.booster.display_name : '?' }))) return;
    run({ action: 'capture', order_id: o.id }, t('Incassati {price}.', { price }));
  };
  const complete = () => run({ action: 'complete', order_id: o.id }, t('Ordine #{n} completato.', { n: o.number }));
  const cancel = () => {
    const text = o.status === 'pending' ? t('Annullare l’ordine #{n}? Il cliente non ha ancora pagato.', { n: o.number })
      : t('Annullare l’ordine #{n}? Il blocco di {price} sulla carta del cliente viene rilasciato e non paga nulla.', { n: o.number, price });
    if (confirm(text)) run({ action: 'cancel', order_id: o.id }, t('Ordine #{n} annullato.', { n: o.number }));
  };

  return (
    <article className="order">
      <div className="row1">
        <div className="ttl"><span className="num">#{o.number}</span>{orderTitle(t, o.title)}</div>
        <div className="price">{price}</div>
      </div>
      <div className="meta">
        <Badge status={o.status} labels={STATUS_ADMIN} />
        <span>{o.method === 'stripe' ? t('Carta (Stripe)') : 'PayPal'}</span>
        <span>{t('Cliente:')} <b>{o.customer ? o.customer.display_name : '?'}</b>{o.customer ? ' · ' + o.customer.email : ''}</span>
        <span>Epic: <b>{o.epic}</b></span>
        <span>{when(o.created_at)}</span>
        {o.booster ? <span>{coaching ? t('Coach:') : t('Booster:')} <b>{o.booster.display_name}</b></span> : null}
      </div>
      <div className="acts">
        {(o.status === 'authorized' || o.status === 'assigned') && (
          <>
            <select className="sel" value={boosterId} onChange={e => setBoosterId(e.target.value)} aria-label={t('Booster per l’ordine #{n}', { n: o.number })}>
              <option value="">{coaching ? t('Scegli il coach') : t('Scegli il booster')}</option>
              {boosters.map(b => <option key={b.id} value={b.id}>{b.display_name + ' · ' + b.email + (b.role === 'admin' ? ' (admin)' : '')}</option>)}
            </select>
            <button type="button" className={'btn btn-sm' + (o.status === 'authorized' ? ' btn-blue' : '')} disabled={busy} onClick={assign}>
              {o.status === 'authorized' ? t('Assegna') : coaching ? t('Cambia coach') : t('Cambia booster')}
            </button>
            {!boosters.length && <span className="small muted">{t('Nessun booster: nella scheda Utenti imposta il ruolo “Booster” a qualcuno (gli admin si possono assegnare da soli).')}</span>}
          </>
        )}
        {o.status === 'assigned' && <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={capture}>{t('Incassa {price}', { price })}</button>}
        {o.status === 'active' && <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={complete}>{t('Segna completato')}</button>}
        {['pending', 'authorized', 'assigned'].includes(o.status) && (
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={cancel}>{o.status === 'pending' ? t('Annulla') : t('Annulla e rilascia')}</button>
        )}
        {o.chat ? <ChatButton chat={chat} /> : null}
        <button type="button" className="btn btn-sm" aria-expanded={history.open} onClick={history.toggle}>{t('Storico')}</button>
      </div>
      <History open={history.open} load={history.load} />
      {chat.open ? <Chat orderId={o.id} kind={o.kind} number={o.number} /> : null}
    </article>
  );
}

export default function AdminOrders({ active }) {
  const { t } = useLang();
  const [filter, setFilter] = useState('authorized');
  const [q, setQ] = useState('');
  const search = useDebounced(q, 300);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // The orders in this filter and the people who can be picked as booster, asked together.
  const list = useLoad(async () => {
    const f = FILTERS.find(x => x.key === filter);
    const [d, b] = await Promise.all([get({ view: 'orders', status: f.st.join(','), q: search }), get({ view: 'boosters' })]);
    return { orders: d.orders, counts: d.counts, boosters: b.boosters };
  }, [filter, search], active);

  useFresh(list.reload, active && !busy);

  // One action at a time; the buttons stay locked until the refreshed list is on screen.
  async function run(body, okText) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await post(body); toast(okText); } catch (e) { toast(t.error(e.message), true); }
    await list.reload();
    busyRef.current = false;
    setBusy(false);
  }

  const { data } = list;
  let body;
  if (list.error) body = <LoadError error={list.error} onRetry={list.reload} />;
  else if (!data) body = <OrderSkeletons count={3} />;
  else if (!data.orders.length) body = <Empty>{filter === 'authorized' ? t('Nessun ordine in attesa di un booster.') : t('Nessun ordine qui.')}</Empty>;
  else body = data.orders.map(o => <OrderCard key={`${o.id}:${o.status}:${o.booster_id || ''}`} o={o} boosters={data.boosters} busy={busy} run={run} refresh={list.reload} />);

  return (
    <section hidden={!active}>
      <div className="chips" role="group" aria-label={t('Filtra per stato')}>
        {FILTERS.map(f => {
          const n = countFor(f, data && data.counts);
          return (
            <button key={f.key} type="button" className={'chip' + (f.hot && n ? ' hot' : '')} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {t(f.label)}<i>{n === null ? '–' : n}</i>
            </button>
          );
        })}
      </div>
      <div className="toolbar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Cerca per numero, cliente, email, nome Epic…')} aria-label={t('Cerca ordini')} inputMode="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </div>
      <div className={'orders' + (list.loading && data ? ' stale' : '')} aria-live="polite" aria-busy={list.loading}>{body}</div>
    </section>
  );
}
