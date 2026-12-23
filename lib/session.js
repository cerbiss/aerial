// Who is signed in, asked once per page load and shared (the header link and the checkout both need it).
// { enabled, user, paypal }: `enabled` is false when the server has no accounts configured: checkout then works as a
// guest. `paypal` says whether the server can take PayPal, so a method that cannot work is never offered.
let ask = null;

export function getSession() {
  if (!ask) {
    ask = fetch('/api/auth', { credentials: 'same-origin' })
      .then(r => r.json())
      .then(d => ({ enabled: !!d.enabled, user: d.user || null, paypal: !!d.paypal }), () => ({ enabled: false, user: null, paypal: false }));
  }
  return ask;
}
