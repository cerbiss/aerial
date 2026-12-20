'use client';
import { useState } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { useSession } from '@/lib/client.js';
import { OrderSkeletons } from './ui.js';
import AdminOrders from './AdminOrders.js';
import AdminUsers from './AdminUsers.js';

// The admin panel: orders and users. Anyone who is signed in but not an admin sees why they cannot use it.
export default function AdminClient() {
  const [session] = useSession({ required: true });
  const [tab, setTab] = useState('orders');
  const user = session.user;
  const admin = Boolean(user && user.role === 'admin');

  let content;
  if (!user) {
    content = <div className="orders" aria-busy="true"><OrderSkeletons count={3} /></div>;
  } else if (!admin) {
    content = (
      <div className="card">
        <h2>Non hai accesso a questa pagina</h2>
        <p className="muted">Serve un account admin. Per diventarlo: crea l’account sul sito, poi nel database imposta il tuo ruolo su <b>admin</b> (le istruzioni sono nel README).</p>
      </div>
    );
  } else {
    content = (
      <>
        <AdminOrders active={tab === 'orders'} />
        <AdminUsers active={tab === 'users'} meId={user.id} />
      </>
    );
  }

  return (
    <>
      <SiteHeader current="admin" user={user} pending={!user} />
      <main className="wrap" id="main">
        <div className="head">
          <h1>Pannello admin</h1>
          {admin && (
            <div className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'orders'} onClick={() => setTab('orders')}>Ordini</button>
              <button type="button" role="tab" aria-selected={tab === 'users'} onClick={() => setTab('users')}>Utenti</button>
            </div>
          )}
        </div>
        {content}
      </main>
      <SiteFooter />
    </>
  );
}
