import { api } from './client.js';

// Who is signed in, asked once per page load and shared (the header link and the checkout both need it).
// { enabled, user, paypal, deal, again }: `enabled` is false when the server has no accounts configured: checkout then works as a
// guest. `paypal` says whether the server can take PayPal, so a method that cannot work is never offered. `deal` is the
// streamer link the visitor came from: { name, pct, own, used, ask }, or null. It gives no discount when it is
// their `own` or when they have ordered before (`used`); `ask` while they have not said whether to remember it.
// `again`: this customer has ordered before.
let ask = null;

export function getSession() {
  if (!ask) {
    ask = fetch('/api/auth', { credentials: 'same-origin' })
      .then(r => r.json())
      .then(d => ({ enabled: !!d.enabled, user: d.user || null, paypal: !!d.paypal, deal: d.deal || null, again: !!d.again }), () => ({ enabled: false, user: null, paypal: false, deal: null, again: false }));
  }
  return ask;
}

// The visitor's answer. The pages opened after this one must not ask again.
export async function rememberLink(yes) {
  await api('/api/auth', { method: 'POST', body: { action: 'link', remember: yes } });
  ask = getSession().then(a => ({ ...a, deal: a.deal && { ...a.deal, ask: false } }));
}
