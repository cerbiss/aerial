import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/checkout.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// each call opens a Stripe or PayPal session and saves an order: keep it to what a person can do
const route = nodeRoute(handler, { name: 'checkout', limit: { max: 10, windowMs: 60_000 } });
export { route as GET, route as POST };
