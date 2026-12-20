import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/admin.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const route = nodeRoute(handler, { name: 'admin', limit: { max: 60, windowMs: 60_000 }, readLimit: { max: 240, windowMs: 60_000 } });
export { route as GET, route as POST };
