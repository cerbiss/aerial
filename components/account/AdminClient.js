'use client';
import { useState } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { useSession } from '@/lib/client.js';
import { msg } from '@/lib/i18n.js';
import { useLang } from '@/components/LangProvider.js';
import { OrderSkeletons, Tabs } from './ui.js';
import AdminOrders from './AdminOrders.js';
import AdminPartners from './AdminPartners.js';
import AdminUsers from './AdminUsers.js';

// The admin panel: orders, users and streamer links. Anyone who is signed in but not an admin sees why they cannot use it.
export default function AdminClient() {
  const { t } = useLang();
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
        <h2>{t('Non hai accesso a questa pagina')}</h2>
        <p className="muted">{t('Serve un account admin.')}</p>
      </div>
    );
  } else {
    content = (
      <div role="tabpanel" id="admin-panel">
        <AdminOrders active={tab === 'orders'} />
        <AdminUsers active={tab === 'users'} meId={user.id} />
        <AdminPartners active={tab === 'partners'} />
      </div>
    );
  }

  return (
    <>
      <SiteHeader current="admin" user={user} pending={!user} />
      <main className="wrap" id="main">
        <div className="head">
          <h1>{t('Pannello admin')}</h1>
          {admin && (
            <Tabs value={tab} onChange={setTab} items={[['orders', msg('Ordini')], ['users', msg('Utenti')], ['partners', msg('Streamer')]]} panel="admin-panel" />
          )}
        </div>
        {content}
      </main>
      <SiteFooter />
    </>
  );
}
