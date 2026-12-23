'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { ROLE_LABEL } from '@/lib/client.js';
import { useLang } from '@/components/LangProvider.js';
import { get, post } from './adminApi.js';
import { LoadError } from './ui.js';
import { useDebounced, useLoad } from './useLoad.js';

const ROLES = ['customer', 'booster', 'admin'];

function UserRow({ u, self, busy, act }) {
  const { t, when } = useLang();
  const [picked, setPicked] = useState(null);   // the role just chosen, shown until the refreshed list arrives

  async function changeRole(e) {
    const role = e.target.value;
    if (role === 'admin' && !confirm(t('Rendere {email} amministratore? Potrà rimborsare ordini e gestire tutti gli utenti.', u))) return;
    setPicked(role);
    await act({ action: 'set_role', user_id: u.id, role }, t('{name} ora è {role}.', { name: u.display_name, role: t(ROLE_LABEL[role]) }));
    setPicked(null);
  }
  function toggleBan() {
    if (!u.banned && !confirm(t('Sospendere {email}? Non potrà più accedere né ordinare.', u))) return;
    act({ action: 'set_banned', user_id: u.id, banned: !u.banned }, u.banned ? t('Account riattivato.') : t('Account sospeso.'));
  }

  return (
    <tr className={u.banned ? 'banned' : ''}>
      <td className="who"><b>{u.display_name || '—'}{self ? t(' (tu)') : ''}</b><span>{u.email}</span></td>
      <td>{u.epic_name || '—'}</td>
      <td>
        <select className="sel" value={picked || u.role} onChange={changeRole} disabled={self || busy} aria-label={t('Ruolo di {email}', u)}>
          {ROLES.map(r => <option key={r} value={r}>{t(ROLE_LABEL[r])}</option>)}
        </select>
      </td>
      <td>
        {u.banned ? <span className="badge st-canceled">{t('Sospeso')}</span> : null}{' '}
        <button type="button" className={'btn btn-sm' + (u.banned ? '' : ' btn-danger')} disabled={self || busy} onClick={toggleBan}>{u.banned ? t('Riattiva') : t('Sospendi')}</button>
      </td>
      <td className="muted small">{when(u.created_at)}</td>
    </tr>
  );
}

function Message({ children }) {
  return <tr><td colSpan={5} className="muted">{children}</td></tr>;
}

export default function AdminUsers({ active, meId }) {
  const { t } = useLang();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const search = useDebounced(q, 300);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  // Asked each time the tab is opened, so the list is never older than the visit.
  const list = useLoad(() => get({ view: 'users', q: search, role }), [search, role], active);

  async function act(body, okText) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await post(body); toast(okText); } catch (e) { toast(t.error(e.message), true); }
    await list.reload();
    busyRef.current = false;
    setBusy(false);
  }

  const { data } = list;
  let rows;
  if (list.error) rows = <tr><td colSpan={5}><LoadError error={list.error} onRetry={list.reload} /></td></tr>;
  else if (!data) rows = Array.from({ length: 4 }, (_, i) => (
    <tr key={i} aria-hidden="true">{[70, 45, 45, 45, 30].map((w, j) => <td key={j}><span className={'skel skel-' + w} /></td>)}</tr>
  ));
  else if (!data.users.length) rows = <Message>{t('Nessun utente trovato.')}</Message>;
  else rows = data.users.map(u => <UserRow key={u.id} u={u} self={u.id === meId} busy={busy} act={act} />);

  return (
    <section hidden={!active}>
      <div className="toolbar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Cerca per nome, email o nome Epic…')} aria-label={t('Cerca utenti')} inputMode="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <select className="sel" value={role} onChange={e => setRole(e.target.value)} aria-label={t('Filtra per ruolo')}>
          <option value="">{t('Tutti i ruoli')}</option><option value="customer">{t('Clienti')}</option><option value="booster">Booster</option><option value="admin">Admin</option>
        </select>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{t('Utente')}</th><th>Epic</th><th>{t('Ruolo')}</th><th>{t('Stato')}</th><th>{t('Iscritto')}</th></tr></thead>
          <tbody className={list.loading && data ? 'stale' : ''} aria-busy={list.loading}>{rows}</tbody>
        </table>
      </div>
      <p className="small muted table-note">{t('Chi ha il ruolo Booster o Admin compare nell’elenco per assegnare gli ordini. Quelli che assegni a te stesso li trovi in “Il mio account”.')}</p>
    </section>
  );
}
