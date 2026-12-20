'use client';
import { useState } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { toast } from '@/components/Toaster.js';
import { api, money, when, ROLE_LABEL, useSession } from '@/lib/client.js';
import { Badge, Empty, FieldSkeletons, FormError, LoadError, OrderSkeletons } from './ui.js';
import { useLoad } from './useLoad.js';

function OrderRow({ o, withMoney }) {
  return (
    <article className="order">
      <div className="row1">
        <div className="ttl"><span className="num">#{o.number}</span>{o.title}</div>
        {withMoney ? <div className="price">{money(o.amount_cents)}</div> : null}
      </div>
      <div className="meta">
        <Badge status={o.status} />
        <span>{when(o.created_at)}</span>
        {o.booster ? <span>Booster: <b>{o.booster.display_name}</b></span> : null}
        {o.epic ? <span>Giocatore: <b>{o.epic}</b></span> : null}
      </div>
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
      {rows.length ? rows.map(o => <OrderRow key={o.id} o={o} withMoney={withMoney} />) : <Empty>{emptyText}</Empty>}
    </div>
  );
}

function ProfileForm({ user, onSaved }) {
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
      toast('Profilo salvato.');
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate>
      <FormError>{error}</FormError>
      <label className="f"><span>Nome</span><input type="text" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="nickname" enterKeyHint="next" /></label>
      <label className="f">
        <span>Nome Epic Games</span>
        <input type="text" value={epic} onChange={e => setEpic(e.target.value)} maxLength={32} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
        <small>Quello con cui il booster ti trova in gioco. Si compila anche da solo al primo ordine.</small>
      </label>
      <label className="f"><span>Email</span><input type="email" value={user.email} disabled readOnly /></label>
      <button className="btn btn-blue" type="submit" disabled={busy}>{busy ? 'Salvo…' : 'Salva'}</button>
    </form>
  );
}

export default function AccountClient() {
  const [session] = useSession({ required: true });
  const [saved, setSaved] = useState(null);                 // the profile as the server returned it after a save
  const orders = useLoad(() => api('/api/account'), []);    // asked in parallel with the session
  const user = saved || session.user;
  const works = user && (user.role === 'booster' || user.role === 'admin');
  const showAssigned = orders.data ? Boolean(orders.data.assigned) : Boolean(works && !orders.error);

  return (
    <>
      <SiteHeader current="account" user={user} pending={!user} />
      <main className="wrap mid">
        <div className="head">
          <div>
            <h1>{user ? 'Ciao, ' + user.display_name : 'Il mio account'}</h1>
            <p className="muted small who">{user ? user.email + ' · ' + (ROLE_LABEL[user.role] || user.role) : <span className="skel skel-45" />}</p>
          </div>
          {user && user.role === 'admin' ? <a className="btn btn-sm" href="/admin">Apri il pannello admin</a> : null}
        </div>

        {showAssigned && (
          <section className="card">
            <h2>Ordini assegnati a te</h2>
            <p className="muted small">Qui trovi il lavoro che l’admin ti ha affidato. Il nome Epic è quello con cui invitare il cliente.</p>
            <OrderList load={orders} pick={d => d.assigned || []} withMoney={false} emptyText="Nessun ordine assegnato per ora." />
          </section>
        )}

        <section className="card">
          <h2>I miei ordini</h2>
          <OrderList load={orders} pick={d => d.orders} withMoney emptyText="Non hai ancora ordini." />
          <p className="card-foot"><a className="btn btn-blue btn-sm" href="/#price">Nuovo ordine</a></p>
        </section>

        <section className="card">
          <h2>Il mio profilo</h2>
          {user ? <ProfileForm user={user} onSaved={setSaved} /> : <FieldSkeletons count={3} />}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
