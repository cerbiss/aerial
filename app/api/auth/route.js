import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/auth.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// sign-in, sign-up and password recovery: a person needs a handful of tries a minute, a script needs hundreds
const route = nodeRoute(handler, { name: 'auth', limit: { max: 20, windowMs: 60_000 }, readLimit: { max: 120, windowMs: 60_000 } });
export { route as GET, route as POST };
