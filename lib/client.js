// Helpers shared by the client components of the account area (login, account, admin).
// Everything that comes from the server is rendered by React as text, never as HTML.
import { useEffect, useState } from 'react';
import { msg } from './i18n.js';

export async function api(url, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'X-Requested-With': 'aerial' } };
  if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  let r;
  try { r = await fetch(url, init); } catch (e) { throw Object.assign(new Error(msg('Connessione assente. Riprova.')), { status: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || msg('Qualcosa è andato storto. Riprova.')), { status: r.status });
  return d;
}

// The words for each order status: what the customer reads, the same for a coaching order (a coach instead of a
// booster), what the booster or coach reads, and what the admin reads. The flow is in server/api/_lib/orders.js.
export const STATUS_CUSTOMER = {
  pending: msg('In attesa di pagamento'), paid: msg('In attesa di un booster'), assigned: msg('Booster assegnato'), active: msg('In corso'),
  delivered: msg('Da confermare'), completed: msg('Completato'), refunded: msg('Rimborsato'), canceled: msg('Annullato'),
};
export const STATUS_COACHING = { ...STATUS_CUSTOMER, paid: msg('In attesa di un coach'), assigned: msg('Coach assegnato') };
export const STATUS_WORK = { ...STATUS_CUSTOMER, assigned: msg('Da iniziare'), delivered: msg('Aspetta la conferma del cliente') };
export const STATUS_ADMIN = {
  ...STATUS_CUSTOMER, pending: msg('Non pagato'), paid: msg('Pagato, da assegnare'), assigned: msg('Assegnato'), delivered: msg('Aspetta la conferma del cliente'),
};
export const ROLE_LABEL = { customer: msg('Cliente'), booster: msg('Booster'), admin: msg('Admin') };

// "12,50", "12.5" or "12" → cents; NaN for anything else
export const centsOf = text => (/^\d{1,5}([.,]\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text.trim().replace(',', '.')) * 100) : NaN);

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
      if (required && !d.user) { location.replace((/^\/en(\/|$)/.test(location.pathname) ? '/en' : '') + '/accedi?next=' + encodeURIComponent(location.pathname)); return; }
      setState({ loading: false, user: d.user || null, enabled: d.enabled !== false });
    });
    return () => { live = false; };
  }, [required, skip]);
  return [state, setState];
}

export async function logout() {
  try { await api('/api/auth', { method: 'POST', body: { action: 'logout' } }); } catch (e) { /* the cookies are cleared either way */ }
  location.href = /^\/en(\/|$)/.test(location.pathname) ? '/en' : '/';
}
