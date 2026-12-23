'use client';
import { useState } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { toast } from '@/components/Toaster.js';
import { api, ROLE_LABEL, STATUS_COACHING, STATUS_CUSTOMER, useSession } from '@/lib/client.js';
import { orderTitle } from '@/lib/i18n.js';
import { useLang } from '@/components/LangProvider.js';
import Swap from '@/components/Swap.js';
import { Chat, ChatButton, useChat } from './Chat.js';
import { Badge, Empty, FieldSkeletons, FormError, LoadError, OrderSkeletons, Progress } from './ui.js';
import { useFresh, useLoad } from './useLoad.js';

function OrderRow({ o, withMoney, refresh }) {
  const { t, money, when } = useLang();
  const chat = useChat(o.unread, refresh);
  const coaching = o.kind === 'coaching';
  return (
    <article className="order">
      <div className="row1">
        <div className="ttl"><span className="num">#{o.number}</span>{orderTitle(t, o.title)}</div>
        {withMoney ? <div className="price">{money(o.amount_cents)}</div> : null}
      </div>
      <div className="meta">
        <Badge status={o.status} labels={coaching ? STATUS_COACHING : STATUS_CUSTOMER} />
        <span>{when(o.created_at)}</span>
        {o.booster ? <span>{coaching ? t('Coach:') : t('Booster:')} <b>{o.booster.display_name}</b></span> : null}
        {o.epic ? <span>{t('Giocatore:')} <b>{o.epic}</b></span> : null}
      </div>
      {withMoney ? <Progress status={o.status} kind={coaching ? 'coaching' : 'boost'} /> : null}
      {o.chat ? <div className="acts"><ChatButton chat={chat} /></div> : null}
      {chat.open ? <Chat orderId={o.id} kind={o.kind} number={o.number} /> : null}
    </article>
  );
}

// The list of orders, or what stands in for it: placeholders while loading, the error with a retry.
function OrderList({ load, pick, withMoney, emptyText }) {
  if (load.error) return <div className="orders"><LoadError error={load.error} onRetry={load.reload} /></div>;
  if (!load.data) return <div className="orders" aria-busy="true"><OrderSkeletons /></div>;
  const rows = pick(load.data);
  return (
    <div className={'orders' + (load.loading ? ' stale' : '')}>
      {rows.length ? rows.map(o => <OrderRow key={o.id} o={o} withMoney={withMoney} refresh={load.reload} />) : <Empty>{emptyText}</Empty>}
    </div>
  );
}

function ProfileForm({ user, onSaved }) {
  const { t } = useLang();
  const [name, setName] = useState(user.display_name);
  const [epic, setEpic] = useState(user.epic_name || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(ev) {
    ev.preventDefault();
    setError('');
    setBusy(true);
    try {
      const d = await api('/api/account', { method: 'PATCH', body: { display_name: name, epic_name: epic } });
      onSaved(d.user);
      setName(d.user.display_name);
      setEpic(d.user.epic_name || '');
      toast(t('Profilo salvato.'));
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>{t('Nome')}</span><input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="nickname" enterKeyHint="next" /></label>
      <label className="f">
        <span>{t('Nome Epic Games')}</span>
        <input type="text" value={epic} onChange={e => setEpic(e.target.value)} maxLength={32} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
        <small>{t('Quello con cui il booster ti trova in gioco. Si compila anche da solo al primo ordine.')}</small>
      </label>
      <label className="f"><span>Email</span><input type="email" value={user.email} disabled readOnly /></label>
      <button className="btn btn-blue" type="submit" disabled={busy}><Swap>{busy ? t('Salvo…') : t('Salva')}</Swap></button>
    </form>
  );
}

export default function AccountClient() {
  const { t, href } = useLang();
  const [session] = useSession({ required: true });
  const [saved, setSaved] = useState(null);                 // the profile as the server returned it after a save
  const orders = useLoad(() => api('/api/account'), []);    // asked in parallel with the session
  const user = saved || session.user;
  const works = user && (user.role === 'booster' || user.role === 'admin');
  useFresh(orders.reload, Boolean(session.user));           // new messages and new states show up by themselves
  const showAssigned = orders.data ? Boolean(orders.data.assigned) : Boolean(works && !orders.error);

  return (
    <>
      <SiteHeader current="account" user={user} pending={!user} />
      <main className="wrap mid">
        <div className="head">
          <div>
            <h1>{user ? t('Ciao, {name}', { name: user.display_name }) : t('Il mio account')}</h1>
            <p className="muted small who">{user ? user.email + ' · ' + t(ROLE_LABEL[user.role] || user.role) : <span className="skel skel-45" />}</p>
          </div>
          {user && user.role === 'admin' ? <a className="btn btn-sm" href={href('/admin')}>{t('Apri il pannello admin')}</a> : null}
        </div>

        {showAssigned && (
          <section className="card">
            <h2>{t('Ordini assegnati a te')}</h2>
            <p className="muted small">{t('Qui trovi il lavoro che l’admin ti ha affidato. Il nome Epic è quello con cui invitare il cliente.')}</p>
            <OrderList load={orders} pick={d => d.assigned || []} withMoney={false} emptyText={t('Nessun ordine assegnato per ora.')} />
          </section>
        )}

        <section className="card">
          <h2>{t('I miei ordini')}</h2>
          <OrderList load={orders} pick={d => d.orders} withMoney emptyText={t('Non hai ancora ordini. Calcola il tuo boost: vedi il prezzo prima di pagare.')} />
          <p className="card-foot"><a className="btn btn-blue btn-sm" href={href('/#price')}>{t('Nuovo ordine')}</a></p>
        </section>

        <section className="card">
          <h2>{t('Il mio profilo')}</h2>
          {user ? <ProfileForm user={user} onSaved={setSaved} /> : <FieldSkeletons count={3} />}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
