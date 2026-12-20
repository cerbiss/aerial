import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/paypal-return.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const route = nodeRoute(handler, { name: 'paypal-return' });
export { route as GET };
