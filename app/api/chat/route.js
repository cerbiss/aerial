import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/chat.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// an open chat asks for news every few seconds: about 12 reads a minute, with room for a few tabs
const route = nodeRoute(handler, { name: 'chat', maxBody: 16 * 1024, limit: { max: 40, windowMs: 60_000 }, readLimit: { max: 120, windowMs: 60_000 } });
export { route as GET, route as POST };
