import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/account.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const route = nodeRoute(handler, { name: 'account', limit: { max: 30, windowMs: 60_000 }, readLimit: { max: 120, windowMs: 60_000 } });
export { route as GET, route as PATCH, route as POST };
