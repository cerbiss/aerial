import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/stripe-webhook.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// signed by Stripe: the body must reach the handler byte for byte, so it is not parsed here, and the
// handler checks the signature itself (no rate limit: Stripe retries and bursts)
const route = nodeRoute(handler, { name: 'stripe-webhook', raw: true, maxBody: 512 * 1024 });
export { route as GET, route as POST };
