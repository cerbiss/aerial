// Who is signed in, asked once per page load and shared (the header link and the checkout both need it).
// { enabled, user }: `enabled` is false when the server has no accounts configured: checkout then works as a guest.
let ask = null;

export function getSession() {
  if (!ask) {
    ask = fetch('/api/auth', { credentials: 'same-origin' })
      .then(r => r.json())
      .then(d => ({ enabled: !!d.enabled, user: d.user || null }), () => ({ enabled: false, user: null }));
  }
  return ask;
}
