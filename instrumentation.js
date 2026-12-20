// Runs once when the server starts. With AERIAL_FAKE=1 (npm run dev:fake) it swaps Supabase, Stripe and
// PayPal for in-memory fakes (see instrumentation-node.js). In production this does nothing.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.AERIAL_FAKE === '1') await import('./instrumentation-node.js');
}
