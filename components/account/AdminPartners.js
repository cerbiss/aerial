'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { useLang } from '@/components/LangProvider.js';
import { centsOf } from '@/lib/client.js';
import { msg } from '@/lib/i18n.js';
import P from '@/lib/pricing.js';
import { get, post } from './adminApi.js';
import { LinkSums, useCopyLink } from './MyLink.js';
import { Empty, LoadError, OrderSkeletons } from './ui.js';
import { useLoad } from './useLoad.js';

const slugOf = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '').replace(/^[_-]+/, '').slice(0, 30);
const whole = text => (/^\d{1,2}$/.test(text.trim()) ? Number(text) : NaN);

// A new link, or the terms of one that exists (`p`). The example shows what the percentages mean in euros.
function LinkForm({ p, others, busy, run, onClose }) {
  const { t, money } = useLang();
  const [v, setV] = useState(p ? { name: p.name, slug: p.slug, email: p.email, brought_by: p.brought_by || '', discount: String(p.discount_pct), share: String(p.share_pct), finder: String(p.finder_pct) }
    : { name: '', slug: '', email: '', brought_by: '', discount: '5', share: '15', finder: '5' });
  const [typed, setTyped] = useState(Boolean(p));             // the address follows the name until it is edited
  const set = key => e => { const x = e.target.value; setV(s => ({ ...s, [key]: x, ...(key === 'name' && !typed ? { slug: slugOf(x) } : {}) })); };

  const discount = whole(v.discount), share = whole(v.share), finder = v.brought_by ? whole(v.finder) : 5;   // the last field shows only when somebody brought them in
  const boss = others.find(o => o.id === v.brought_by);
  const paid = P.off(P.toCents(P.COACHING.five.eur), discount || 0);
  const fine = v.name.trim().length > 1 && v.slug.length > 1 && [discount, share, finder].every(Number.isInteger);

  const send = async e => {
    e.preventDefault();
    const body = { name: v.name, email: v.email, brought_by: v.brought_by || null, discount_pct: discount, share_pct: share, finder_pct: finder };
    const ok = await run(p ? { action: 'partner_update', partner_id: p.id, ...body } : { action: 'partner_create', slug: v.slug, ...body }, p ? t('Link aggiornato.') : t('Link creato.'));
    if (ok) onClose();
  };
  const pct = (key, label) => <label className="f"><span>{label}</span><input type="text" inputMode="numeric" maxLength={2} value={v[key]} onChange={set(key)} /></label>;

  return (
    <form className="refund" onSubmit={send}>
      <div className="refund-part">
        <label className="f"><span>{t('Nome dello streamer')}</span><input type="text" value={v.name} onChange={set('name')} maxLength={40} autoComplete="off" /></label>
        {p ? null : (
          <label className="f"><span>{t('Link')}</span><input type="text" value={v.slug} onChange={e => { setTyped(true); setV(s => ({ ...s, slug: e.target.value.toLowerCase() })); }} maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <small>{`/r/${v.slug || '…'}`} · {t('poi non si cambia più')}</small></label>
        )}
        <label className="f"><span>{t('Email del suo account')}</span><input type="email" value={v.email} onChange={set('email')} autoComplete="off" spellCheck={false} /><small>{t('Facoltativa: così vede i guadagni in “Il mio account”.')}</small></label>
        <label className="f"><span>{t('Portato da')}</span>
          <select value={v.brought_by} onChange={set('brought_by')}><option value="">{t('Nessuno')}</option>{others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        </label>
        {pct('discount', t('Sconto al cliente, %'))}
        {pct('share', t('Quota allo streamer, %'))}
        {v.brought_by ? pct('finder', t('Quota a chi l’ha portato, %')) : null}
      </div>
      <p className="small muted">
        {fine ? t('Esempio, 5 sessioni di coaching: il cliente paga {price}, allo streamer vanno {cents}.', { price: money(paid), cents: money(P.shareOf({ amount_cents: paid }, share)) }) : t('Scrivi nome, link e percentuali intere.')}{' '}
        {fine && boss ? t('A {name} vanno {cents}.', { name: boss.name, cents: money(P.shareOf({ amount_cents: paid }, finder)) }) : null}{' '}
        {p ? t('Le nuove percentuali valgono solo per i prossimi ordini.') : null}
      </p>
      <div className="btns">
        <button type="submit" className="btn btn-sm btn-blue" disabled={busy || !fine}>{p ? t('Salva') : t('Crea il link')}</button>
        <button type="button" className="btn btn-sm" onClick={onClose}>{t('Indietro')}</button>
      </div>
    </form>
  );
}

// The money leaves from the admin's bank or PayPal, not from here: this only remembers that it did.
function PayForm({ p, busy, run, onClose }) {
  const { t, lang, money } = useLang();
  const [text, setText] = useState((p.due_cents / 100).toFixed(2).replace('.', lang === 'it' ? ',' : '.'));
  const cents = centsOf(text), valid = cents > 0 && cents <= p.due_cents;
  const send = async e => {
    e.preventDefault();
    if (valid && await run({ action: 'partner_pay', partner_id: p.id, cents, paid_cents: p.paid_cents }, t('Segnati {price} a {name}.', { price: money(cents), name: p.name }))) onClose();
  };
  return (
    <form className="refund" onSubmit={send}>
      <label className="f"><span>{t('Importo in euro')}</span><input type="text" inputMode="decimal" value={text} onChange={e => setText(e.target.value)} aria-invalid={!valid} /></label>
      <p className="small muted">{valid ? t('Il sito non manda soldi: prima fai il pagamento, poi segnalo qui.') : t('Scrivi un importo fino a {price}.', { price: money(p.due_cents) })}</p>
      <div className="btns">
        <button type="submit" className="btn btn-sm btn-blue" disabled={busy || !valid}>{t('L’ho pagato')}</button>
        <button type="button" className="btn btn-sm" onClick={onClose}>{t('Indietro')}</button>
      </div>
    </form>
  );
}

function LinkCard({ p, all, busy, run }) {
  const { t, money, when } = useLang();
  const { copy } = useCopyLink();
  const [open, setOpen] = useState('');                        // which panel is open: pay, edit or history
  const toggle = what => () => setOpen(o => (o === what ? '' : what));
  const boss = all.find(x => x.id === p.brought_by);
  const flip = () => {
    if (p.active && !confirm(t('Spegnere il link di {name}? Chi lo apre non avrà più lo sconto.', p))) return;
    run({ action: 'partner_active', partner_id: p.id, active: !p.active }, p.active ? t('Link spento.') : t('Link riacceso.'));
  };
  return (
    <article className="order">
      <div className="row1"><div className="ttl">{p.name} <span className="num">/r/{p.slug}</span></div>{p.active ? null : <span className="badge st-canceled">{t('Spento')}</span>}</div>
      <div className="meta">
        <span>{t('Sconto {a}%, quota {b}%', { a: p.discount_pct, b: p.share_pct })}</span>
        {boss ? <span>{t('Portato da')} <b>{boss.name}</b> ({p.finder_pct}%)</span> : null}
        <span>{t('Ordini:')} <b>{p.orders}</b></span>
        <span>{p.email || t('Nessun account collegato')}</span>
      </div>
      <LinkSums p={p} labels={[msg('In arrivo'), msg('Da pagare'), msg('Già pagati')]} />
      <div className="acts">
        <button type="button" className="btn btn-sm" onClick={() => copy(p.slug)}>{t('Copia link')}</button>
        {p.due_cents > 0 ? <button type="button" className="btn btn-sm btn-blue" aria-expanded={open === 'pay'} onClick={toggle('pay')}>{t('Segna pagato')}</button> : null}
        <button type="button" className="btn btn-sm" aria-expanded={open === 'edit'} onClick={toggle('edit')}>{t('Modifica')}</button>
        {p.payouts.length ? <button type="button" className="btn btn-sm" aria-expanded={open === 'history'} onClick={toggle('history')}>{t('Pagamenti')}</button> : null}
        <button type="button" className={'btn btn-sm' + (p.active ? ' btn-danger' : '')} disabled={busy} onClick={flip}>{p.active ? t('Spegni') : t('Riaccendi')}</button>
      </div>
      {open === 'pay' && p.due_cents > 0 ? <PayForm p={p} busy={busy} run={run} onClose={() => setOpen('')} /> : null}
      {open === 'edit' ? <LinkForm p={p} others={all.filter(x => x.id !== p.id)} busy={busy} run={run} onClose={() => setOpen('')} /> : null}
      {open === 'history' && p.payouts.length ? (
        <ul className="ledger">
          {p.payouts.map(x => (
            <li key={x.id} className={x.undone ? 'undone' : ''}><span>{when(x.created_at)}</span>
              <span><b>{money(x.cents)}</b>{x.undone ? <small>{t('Annullato')}</small>
                : <button type="button" className="linklike small" disabled={busy} onClick={() => { if (confirm(t('Annullare il pagamento di {price}? Torna tra quelli da pagare.', { price: money(x.cents) }))) run({ action: 'partner_unpay', payout_id: x.id }, t('Pagamento annullato.')); }}>{t('Annulla')}</button>}</span></li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

export default function AdminPartners({ active }) {
  const { t } = useLang();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const list = useLoad(() => get({ view: 'partners' }), [], active);

  // One action at a time; answers whether it worked, so a form closes only then. After a failure too the list is asked
  // again, quietly: the server may have done it and the answer got lost.
  async function run(body, okText) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    let ok = true;
    try { await post(body); toast(okText); } catch (e) { ok = false; toast(t.error(e.message), true); }
    await list.reload(ok ? undefined : { quiet: true });
    busyRef.current = false;
    setBusy(false);
    return ok;
  }

  const rows = list.data && list.data.partners;
  return (
    <section hidden={!active}>
      <div className="toolbar">
        <p className="small muted">{t('Ogni streamer ha un link da dare agli spettatori: chi lo apre ha lo sconto sul primo ordine, lo streamer una quota di quell’ordine.')}</p>
        <button type="button" className="btn btn-blue btn-sm" aria-expanded={adding} disabled={!rows} onClick={() => setAdding(a => !a)}>{t('Nuovo link')}</button>
      </div>
      {adding && rows ? <div className="order newlink"><LinkForm others={rows} busy={busy} run={run} onClose={() => setAdding(false)} /></div> : null}
      <div className={'orders' + (list.loading && rows ? ' stale' : '')} aria-busy={list.loading}>
        {list.error ? <LoadError error={list.error} onRetry={list.reload} /> : !rows ? <OrderSkeletons /> : rows.length ? rows.map(p => <LinkCard key={p.id} p={p} all={rows} busy={busy} run={run} />) : <Empty>{t('Nessun link per ora. Creane uno con “Nuovo link”.')}</Empty>}
      </div>
    </section>
  );
}
