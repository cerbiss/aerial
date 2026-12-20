'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { money, when, STATUS_ADMIN } from '@/lib/client.js';
import { get, post } from './adminApi.js';
import { Badge, Empty, LoadError, OrderSkeletons } from './ui.js';
import { useDebounced, useLoad } from './useLoad.js';

const FILTERS = [
  { key: 'authorized', label: 'Da assegnare', st: ['authorized'], hot: true },
  { key: 'assigned', label: 'Da incassare', st: ['assigned'] },
  { key: 'active', label: 'In corso', st: ['capturing', 'active'] },
  { key: 'completed', label: 'Completati', st: ['completed'] },
  { key: 'canceled', label: 'Annullati', st: ['canceled'] },
  { key: 'pending', label: 'Non pagati', st: ['pending'] },
  { key: 'all', label: 'Tutti', st: [] },
];

function countFor(f, counts) {
  if (!counts) return null;
  return f.key === 'all' ? Object.values(counts).reduce((a, b) => a + b, 0) : f.st.reduce((a, s) => a + (counts[s] || 0), 0);
}

// What happened to one order. Loaded the first time it is opened.
const EVENT_LABEL = e => ({
  created: 'Ordine creato', authorized: 'Pagamento bloccato dal cliente',
  assigned: 'Assegnato a ' + ((e.data || {}).booster || '?'), captured: 'Importo incassato',
  capture_failed: 'Incasso fallito: ' + ((e.data || {}).error || ''), canceled: 'Annullato',
  cancel_failed: 'Rilascio del blocco fallito: ' + ((e.data || {}).error || ''), completed: 'Segnato come completato',
}[e.type] || e.type);

function useHistory(orderId) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const load = useLoad(() => get({ view: 'history', order_id: orderId }), [orderId], asked);
  return { open, load, toggle: () => { setOpen(o => !o); setAsked(true); } };
}

function History({ open, load }) {
  if (!open) return null;
  let rows;
  if (load.error) {
    rows = <li>{load.error.message} <button type="button" className="linklike" onClick={load.reload}>Riprova</button></li>;
  } else if (!load.data) {
    rows = <li role="status">Caricamento…</li>;
  } else if (!load.data.events.length) {
    rows = <li>Nessun evento.</li>;
  } else {
    rows = load.data.events.map((e, i) => <li key={i}>{when(e.created_at)} — <b>{EVENT_LABEL(e)}</b> ({e.actor})</li>);
  }
  return <ul className="hist">{rows}</ul>;
}

function OrderCard({ o, boosters, busy, run }) {
  const [boosterId, setBoosterId] = useState(o.booster_id || '');
  const history = useHistory(o.id);
  const price = money(o.amount_cents);

  const assign = () => {
    if (!boosterId) return toast('Scegli prima un booster.', true);
    run({ action: 'assign', order_id: o.id, booster_id: boosterId }, 'Booster assegnato all’ordine #' + o.number + '.');
  };
  const capture = () => {
    if (!confirm('Incassare ' + price + ' da ' + (o.customer ? o.customer.email : 'questo cliente') + '?\nBooster: ' + (o.booster ? o.booster.display_name : '—') + '.\nL’addebito è definitivo.')) return;
    run({ action: 'capture', order_id: o.id }, 'Incassati ' + price + '.');
  };
  const complete = () => run({ action: 'complete', order_id: o.id }, 'Ordine #' + o.number + ' completato.');
  const cancel = () => {
    const text = o.status === 'pending' ? 'Annullare l’ordine #' + o.number + '? Il cliente non ha ancora pagato.'
      : 'Annullare l’ordine #' + o.number + '? Il blocco di ' + price + ' sulla carta del cliente viene rilasciato e non paga nulla.';
    if (confirm(text)) run({ action: 'cancel', order_id: o.id }, 'Ordine #' + o.number + ' annullato.');
  };

  return (
    <article className="order">
      <div className="row1">
        <div className="ttl"><span className="num">#{o.number}</span>{o.title}</div>
        <div className="price">{price}</div>
      </div>
      <div className="meta">
        <Badge status={o.status} labels={STATUS_ADMIN} />
        <span>{o.method === 'stripe' ? 'Carta (Stripe)' : 'PayPal'}</span>
        <span>Cliente: <b>{o.customer ? o.customer.display_name : '?'}</b>{o.customer ? ' · ' + o.customer.email : ''}</span>
        <span>Epic: <b>{o.epic}</b></span>
        <span>{when(o.created_at)}</span>
        {o.booster ? <span>Booster: <b>{o.booster.display_name}</b></span> : null}
      </div>
      <div className="acts">
        {(o.status === 'authorized' || o.status === 'assigned') && (
          <>
            <select className="sel" value={boosterId} onChange={e => setBoosterId(e.target.value)} aria-label={'Booster per l’ordine #' + o.number}>
              <option value="">— Scegli il booster —</option>
              {boosters.map(b => <option key={b.id} value={b.id}>{b.display_name + ' · ' + b.email + (b.role === 'admin' ? ' (admin)' : '')}</option>)}
            </select>
            <button type="button" className={'btn btn-sm' + (o.status === 'authorized' ? ' btn-blue' : '')} disabled={busy} onClick={assign}>
              {o.status === 'authorized' ? 'Assegna' : 'Cambia booster'}
            </button>
            {!boosters.length && <span className="small muted">Nessun booster: nella scheda Utenti imposta il ruolo “Booster” a qualcuno (gli admin si possono assegnare da soli).</span>}
          </>
        )}
        {o.status === 'assigned' && <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={capture}>Incassa {price}</button>}
        {o.status === 'active' && <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={complete}>Segna completato</button>}
        {['pending', 'authorized', 'assigned'].includes(o.status) && (
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={cancel}>{o.status === 'pending' ? 'Annulla' : 'Annulla e rilascia'}</button>
        )}
        <button type="button" className="btn btn-sm" aria-expanded={history.open} onClick={history.toggle}>Storico</button>
      </div>
      <History open={history.open} load={history.load} />
    </article>
  );
}

export default function AdminOrders({ active }) {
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

  // One action at a time; the buttons stay locked until the refreshed list is on screen.
  async function run(body, okText) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await post(body); toast(okText); } catch (e) { toast(e.message, true); }
    await list.reload();
    busyRef.current = false;
    setBusy(false);
  }

  const { data } = list;
  let body;
  if (list.error) body = <LoadError error={list.error} onRetry={list.reload} />;
  else if (!data) body = <OrderSkeletons count={3} />;
  else if (!data.orders.length) body = <Empty>{filter === 'authorized' ? 'Nessun ordine in attesa di un booster.' : 'Nessun ordine qui.'}</Empty>;
  else body = data.orders.map(o => <OrderCard key={`${o.id}:${o.status}:${o.booster_id || ''}`} o={o} boosters={data.boosters} busy={busy} run={run} />);

  return (
    <section hidden={!active}>
      <div className="chips" role="group" aria-label="Filtra per stato">
        {FILTERS.map(f => {
          const n = countFor(f, data && data.counts);
          return (
            <button key={f.key} type="button" className={'chip' + (f.hot && n ? ' hot' : '')} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}<i>{n === null ? '–' : n}</i>
            </button>
          );
        })}
      </div>
      <div className="toolbar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per numero, cliente, email, nome Epic…" aria-label="Cerca ordini" inputMode="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </div>
      <div className={'orders' + (list.loading && data ? ' stale' : '')} aria-live="polite" aria-busy={list.loading}>{body}</div>
    </section>
  );
}
