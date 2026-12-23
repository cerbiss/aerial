import { nodeRoute } from '@/server/adapter.js';
import handler from '@/server/api/streamer.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// asked while a name is being typed: enough for a person who corrects it a few times, not for a list of guesses
const route = nodeRoute(handler, { name: 'streamer', readLimit: { max: 30, windowMs: 60_000 } });
export { route as GET };
