'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { STATUS_ADMIN } from '@/lib/client.js';
import { msg, orderTitle } from '@/lib/i18n.js';
import { SOURCE_LABEL } from '@/lib/sources.js';
import { useLang } from '@/components/LangProvider.js';
import { get, post } from './adminApi.js';
import { Chat, ChatButton, useChat } from './Chat.js';
import RefundPanel from './RefundPanel.js';
import { Badge, Empty, LoadError, OrderSkeletons } from './ui.js';
import { useDebounced, useFresh, useLoad } from './useLoad.js';

const FILTERS = [
  { key: 'paid', label: msg('Da assegnare'), st: ['paid'], hot: true },
  { key: 'assigned', label: msg('Assegnati'), st: ['assigned'] },
  { key: 'active', label: msg('In corso'), st: ['active'] },
  { key: 'delivered', label: msg('Da confermare'), st: ['delivered'] },
  { key: 'completed', label: msg('Completati'), st: ['completed'] },
  { key: 'refunded', label: msg('Rimborsati'), st: ['refunded'] },
  { key: 'unpaid', label: msg('Non pagati'), st: ['pending', 'canceled'] },
  { key: 'all', label: msg('Tutti'), st: [] },
];

function countFor(f, counts) {
  if (!counts) return null;
  return f.key === 'all' ? Object.values(counts).reduce((a, b) => a + b, 0) : f.st.reduce((a, s) => a + (counts[s] || 0), 0);
}

// What happened to one order. Loaded the first time it is opened.
const WHO = { sistema: msg('sistema'), utente: msg('utente') };
const EVENT_LABEL = {
  created: msg('Ordine creato'), paid: msg('Pagato'), assigned: msg('Assegnato a {booster}'), started: msg('Iniziato'),
  delivered: msg('Segnato come finito'), reopened: msg('Il cliente dice che manca qualcosa: {reason}'), completed: msg('Completato'),
  refunded: msg('Rimborsati {price}'), refund_failed: msg('Rimborso fallito: {error}'), canceled: msg('Annullato'),
  attached: msg('Streamer dell’ordine: {name}'), checkout_failed: msg('La pagina di pagamento non si è aperta: {error}'),
};

function useHistory(orderId) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const load = useLoad(() => get({ view: 'history', order_id: orderId }), [orderId], asked);
  return { open, load, toggle: () => { setOpen(o => !o); setAsked(true); } };
}

function History({ open, load }) {
  const { t, when, money } = useLang();
  if (!open) return null;
  let rows;
  if (load.error) {
    rows = <li>{t.error(load.error.message)} <button type="button" className="linklike" onClick={load.reload}>{t('Riprova')}</button></li>;
  } else if (!load.data) {
    rows = <li role="status">{t('Caricamento…')}</li>;
  } else if (!load.data.events.length) {
    rows = <li>{t('Nessun evento.')}</li>;
  } else {
    rows = load.data.events.map((e, i) => <li key={i}>{when(e.created_at)}: <b>{t(EVENT_LABEL[e.type] || e.type, { booster: '?', error: '', reason: '', ...e.data, name: (e.data || {}).name || t('Nessuno'), price: money((e.data || {}).cents || 0) })}</b> ({t(WHO[e.actor] || e.actor)})</li>);
  }
  return <ul className="hist">{rows}</ul>;
}

// The streamer who sent this customer, chosen by hand when the order does not say: the name was forgotten or misspelt.
function AttachPanel({ o, links, busy, run, onClose }) {
  const { t } = useLang();
  const [id, setId] = useState(o.partner_id || '');
  const send = async e => {
    e.preventDefault();
    await run({ action: 'attach', order_id: o.id, partner_id: id || null }, t('Streamer dell’ordine #{n} aggiornato.', { n: o.number }));
    onClose();
  };
  return (
    <form className="refund" onSubmit={send}>
      <label className="f"><span>{t('Chi ha mandato questo cliente?')}</span>
        <select value={id} onChange={e => setId(e.target.value)}><option value="">{t('Nessuno')}</option>{links.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      </label>
      <p className="small muted">{t('Prende la sua quota su questo ordine. Il cliente ha pagato il prezzo pieno: non cambia niente per lui.')}</p>
      <div className="btns">
        <button type="submit" className="btn btn-sm btn-blue" disabled={busy || id === (o.partner_id || '')}>{t('Salva')}</button>
        <button type="button" className="btn btn-sm" onClick={onClose}>{t('Indietro')}</button>
      </div>
    </form>
  );
}

function OrderCard({ o, boosters, links, busy, run, refresh }) {
  const { t, money, when } = useLang();
  const [boosterId, setBoosterId] = useState(o.booster_id || '');
  const history = useHistory(o.id);
  const chat = useChat(o.unread, refresh);
  const [refund, setRefund] = useState(false);
  const [attach, setAttach] = useState(false);
  const coaching = o.kind === 'coaching';
  const price = money(o.amount_cents);

  const assign = () => {
    if (!boosterId) return toast(t('Scegli prima un booster.'), true);
    run({ action: 'assign', order_id: o.id, booster_id: boosterId }, coaching ? t('Coach assegnato all’ordine #{n}.', { n: o.number }) : t('Booster assegnato all’ordine #{n}.', { n: o.number }));
  };
  const step = (action, done) => run({ action, order_id: o.id }, done);
  const cancel = () => {
    if (confirm(t('Annullare l’ordine #{n}? Il cliente non ha ancora pagato.', { n: o.number }))) step('cancel', t('Ordine #{n} annullato.', { n: o.number }));
  };
  const canAssign = ['paid', 'assigned', 'active'].includes(o.status);
  const canAttach = links.length > 0 && !o.discount_cents && !['pending', 'canceled'].includes(o.status);
  const canRefund = o.paid_at && o.status !== 'refunded' && o.refunded_cents < o.amount_cents && !o.refund_pending_cents;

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
        {o.refunded_cents ? <span>{t('Rimborsati:')} <b>{money(o.refunded_cents)}</b></span> : null}
        {o.link ? <span>{t('Streamer:')} <b>{o.link}</b> ({!o.discount_cents ? t('assegnato a mano') : (o.source === 'link' ? t('dal link') : t('nome scritto dal cliente')) + `, −${money(o.discount_cents)}`})</span> : null}
        {SOURCE_LABEL[o.source] && !o.discount_cents ? <span>{t('Trovati così:')} <b>{t(SOURCE_LABEL[o.source])}{o.source_name ? ` (“${o.source_name}”)` : ''}</b></span> : null}
        {o.booster ? <span>{coaching ? t('Coach:') : t('Booster:')} <b>{o.booster.display_name}</b></span> : null}
      </div>
      <div className="acts">
        {canAssign && (
          <>
            <select className="sel" value={boosterId} onChange={e => setBoosterId(e.target.value)} aria-label={t('Booster per l’ordine #{n}', { n: o.number })}>
              <option value="">{coaching ? t('Scegli il coach') : t('Scegli il booster')}</option>
              {boosters.map(b => <option key={b.id} value={b.id}>{b.display_name + ' · ' + b.email + (b.role === 'admin' ? ' (admin)' : '')}</option>)}
            </select>
            <button type="button" className={'btn btn-sm' + (o.status === 'paid' ? ' btn-blue' : '')} disabled={busy} onClick={assign}>
              {o.status === 'paid' ? t('Assegna') : coaching ? t('Cambia coach') : t('Cambia booster')}
            </button>
            {!boosters.length && <span className="small muted">{t('Nessun booster: nella scheda Utenti imposta il ruolo “Booster” a qualcuno (gli admin si possono assegnare da soli).')}</span>}
          </>
        )}
        {o.status === 'assigned' && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => step('start', t('Ordine #{n} iniziato.', { n: o.number }))}>{t('Segna iniziato')}</button>}
        {o.status === 'active' && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => step('deliver', t('Ordine #{n} finito: ora conferma il cliente.', { n: o.number }))}>{t('Segna finito')}</button>}
        {o.status === 'delivered' && <button type="button" className="btn btn-sm btn-blue" disabled={busy} onClick={() => step('complete', t('Ordine #{n} completato.', { n: o.number }))}>{t('Chiudi come completato')}</button>}
        {o.status === 'pending' && <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={cancel}>{t('Annulla')}</button>}
        {canRefund ? <button type="button" className="btn btn-sm btn-danger" aria-expanded={refund} onClick={() => setRefund(v => !v)}>{t('Rimborsa')}</button> : null}
        {o.refund_pending_cents ? (
          <span className="small muted">{t('Rimborso di {price} in corso', { price: money(o.refund_pending_cents) })}{' '}
            {o.refund_retry ? <button type="button" className="linklike" disabled={busy} onClick={() => run({ action: 'refund', order_id: o.id, amount_cents: o.refund_pending_cents }, t('Rimborsati {price}.', { price: money(o.refund_pending_cents) }))}>{t('Riprova')}</button> : null}
          </span>
        ) : null}
        {o.chat ? <ChatButton chat={chat} /> : null}
        {canAttach ? <button type="button" className="btn btn-sm" aria-expanded={attach} onClick={() => setAttach(v => !v)}>{t('Streamer')}</button> : null}
        <button type="button" className="btn btn-sm" aria-expanded={history.open} onClick={history.toggle}>{t('Storico')}</button>
      </div>
      {refund && canRefund ? <RefundPanel o={o} busy={busy} run={run} onClose={() => setRefund(false)} /> : null}
      {attach && canAttach ? <AttachPanel o={o} links={links} busy={busy} run={run} onClose={() => setAttach(false)} /> : null}
      <History open={history.open} load={history.load} />
      {chat.open ? <Chat orderId={o.id} kind={o.kind} number={o.number} /> : null}
    </article>
  );
}

export default function AdminOrders({ active }) {
  const { t } = useLang();
  const [filter, setFilter] = useState('paid');
  const [q, setQ] = useState('');
  const search = useDebounced(q, 300);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // The orders in this filter and the people who can be picked as booster, asked together.
  const list = useLoad(async () => {
    const f = FILTERS.find(x => x.key === filter);
    const [d, b] = await Promise.all([get({ view: 'orders', status: f.st.join(','), q: search }), get({ view: 'boosters' })]);
    return { orders: d.orders, counts: d.counts, links: d.links || [], boosters: b.boosters };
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
  else if (!data.orders.length) body = <Empty>{filter === 'paid' ? t('Nessun ordine in attesa di un booster.') : t('Nessun ordine qui.')}</Empty>;
  else body = data.orders.map(o => <OrderCard key={`${o.id}:${o.status}:${o.booster_id || ''}`} o={o} boosters={data.boosters} links={data.links} busy={busy} run={run} refresh={list.reload} />);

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
