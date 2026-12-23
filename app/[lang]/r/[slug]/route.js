import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/link.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const route = nodeRoute(handler, { name: 'link', readLimit: { max: 60, windowMs: 60_000 } });
export { route as GET };
