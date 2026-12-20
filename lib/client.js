// Helpers shared by the client components of the account area (login, account, admin).
// Everything that comes from the server is rendered by React as text, never as HTML.
import { useEffect, useState } from 'react';

export async function api(url, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'X-Requested-With': 'aerial' } };
  if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  let r;
  try { r = await fetch(url, init); } catch (e) { throw Object.assign(new Error('Connessione assente. Riprova.'), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Qualcosa è andato storto. Riprova.'), { status: r.status });
  return d;
}

export const money = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
export const when = iso => (iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// Words the customer sees, and the words the admin sees, for each order status.
export const STATUS_CUSTOMER = {
  pending: 'In attesa di pagamento', authorized: 'In attesa di un booster', assigned: 'Booster assegnato',
  capturing: 'Pagamento in corso', active: 'In corso', completed: 'Completato', canceled: 'Annullato',
};
export const STATUS_ADMIN = {
  pending: 'Non pagato', authorized: 'Da assegnare', assigned: 'Assegnato, da incassare',
  capturing: 'Incasso in corso', active: 'Incassato · in corso', completed: 'Completato', canceled: 'Annullato',
};
export const ROLE_LABEL = { customer: 'Cliente', booster: 'Booster', admin: 'Admin' };

// Only same-site paths: never an address on another site.
export const safeNext = (n, fallback = '/account') => (/^\/(?!\/)[A-Za-z0-9\-_/?=&.%#]*$/.test(n || '') ? n : fallback);

/**
 * Who is signed in. Returns [{ loading, user, enabled }, setState].
 * `required`: a visitor who is not signed in is sent to the login page and brought back here after.
 * `skip`: do not ask the server (the caller already knows).
 */
export function useSession({ required = false, skip = false } = {}) {
  const [state, setState] = useState({ loading: !skip, user: null, enabled: true });
  useEffect(() => {
    if (skip) return undefined;
    let live = true;
    api('/api/auth').catch(() => ({ user: null })).then(d => {
      if (!live) return;
      if (required && !d.user) { location.replace('/accedi?next=' + encodeURIComponent(location.pathname)); return; }
      setState({ loading: false, user: d.user || null, enabled: d.enabled !== false });
    });
    return () => { live = false; };
  }, [required, skip]);
  return [state, setState];
}

export async function logout() {
  try { await api('/api/auth', { method: 'POST', body: { action: 'logout' } }); } catch (e) { /* the cookies are cleared either way */ }
  location.href = '/';
}
