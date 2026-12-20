import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/health.js';

export const dynamic = 'force-dynamic';

const route = nodeRoute(handler, { name: 'health' });
export { route as GET, route as HEAD };
