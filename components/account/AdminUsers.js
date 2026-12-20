'use client';
import { useRef, useState } from 'react';
import { toast } from '@/components/Toaster.js';
import { when, ROLE_LABEL } from '@/lib/client.js';
import { get, post } from './adminApi.js';
import { LoadError } from './ui.js';
import { useDebounced, useLoad } from './useLoad.js';

const ROLES = ['customer', 'booster', 'admin'];

function UserRow({ u, self, busy, act }) {
  const [picked, setPicked] = useState(null);   // the role just chosen, shown until the refreshed list arrives

  async function changeRole(e) {
    const role = e.target.value;
    if (role === 'admin' && !confirm('Rendere ' + u.email + ' amministratore? Potrà incassare ordini e gestire tutti gli utenti.')) return;
    setPicked(role);
    await act({ action: 'set_role', user_id: u.id, role }, u.display_name + ' ora è ' + ROLE_LABEL[role] + '.');
    setPicked(null);
  }
  function toggleBan() {
    if (!u.banned && !confirm('Sospendere ' + u.email + '? Non potrà più accedere né ordinare.')) return;
    act({ action: 'set_banned', user_id: u.id, banned: !u.banned }, u.banned ? 'Account riattivato.' : 'Account sospeso.');
  }

  return (
    <tr className={u.banned ? 'banned' : ''}>
      <td className="who"><b>{u.display_name || '—'}{self ? ' (tu)' : ''}</b><span>{u.email}</span></td>
      <td>{u.epic_name || '—'}</td>
      <td>
        <select className="sel" value={picked || u.role} onChange={changeRole} disabled={self || busy} aria-label={'Ruolo di ' + u.email}>
          {ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </td>
      <td>
        {u.banned ? <span className="badge st-canceled">Sospeso</span> : null}{' '}
        <button type="button" className={'btn btn-sm' + (u.banned ? '' : ' btn-danger')} disabled={self || busy} onClick={toggleBan}>{u.banned ? 'Riattiva' : 'Sospendi'}</button>
      </td>
      <td className="muted small">{when(u.created_at)}</td>
    </tr>
  );
}

function Message({ children }) {
  return <tr><td colSpan={5} className="muted">{children}</td></tr>;
}

export default function AdminUsers({ active, meId }) {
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
    try { await post(body); toast(okText); } catch (e) { toast(e.message, true); }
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
  else if (!data.users.length) rows = <Message>Nessun utente trovato.</Message>;
  else rows = data.users.map(u => <UserRow key={u.id} u={u} self={u.id === meId} busy={busy} act={act} />);

  return (
    <section hidden={!active}>
      <div className="toolbar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per nome, email o nome Epic…" aria-label="Cerca utenti" inputMode="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <select className="sel" value={role} onChange={e => setRole(e.target.value)} aria-label="Filtra per ruolo">
          <option value="">Tutti i ruoli</option><option value="customer">Clienti</option><option value="booster">Booster</option><option value="admin">Admin</option>
        </select>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Utente</th><th>Epic</th><th>Ruolo</th><th>Stato</th><th>Iscritto</th></tr></thead>
          <tbody className={list.loading && data ? 'stale' : ''} aria-busy={list.loading}>{rows}</tbody>
        </table>
      </div>
      <p className="small muted table-note">Per far lavorare qualcuno come booster, imposta il suo ruolo su <b>Booster</b>: da quel momento compare nell’elenco per assegnare gli ordini. Anche gli admin compaiono nell’elenco: se lavori tu agli ordini, puoi assegnarli a te stesso e li trovi in “Il mio account”.</p>
    </section>
  );
}
