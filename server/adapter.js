// Runs the Node-style handlers in server/api (req, res) as App Router route handlers.
// The handlers and their tests stay as they are: this is the only place that knows about Request and Response.
// On the way in it also enforces what every endpoint needs: a body size limit, a rate limit on writes,
// and a clean 500 instead of a stack trace when a handler throws.
const { Readable } = require('node:stream');
const { clientIp, hit } = require('./ratelimit.js');

const json = (status, data, headers) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

/**
 * @param handler  async (req, res) => void, as in server/api/*.js
 * @param name     short label for logs and for the rate-limit bucket
 * @param maxBody  largest request body accepted, in bytes
 * @param raw      keep the body as a stream (for signed webhooks) instead of parsing JSON
 * @param limit    { max, windowMs }: allowed writes per client IP (best effort, see ratelimit.js)
 * @param readLimit  the same for reads (GET, HEAD), counted separately and set higher: a read with a bad
 *                 cookie still costs a call to Supabase, so even reads must not be free for a script
 */
function nodeRoute(handler, { name = 'route', maxBody = 64 * 1024, raw = false, limit = null, readLimit = null } = {}) {
  return async function route(request) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const headers = {};
    request.headers.forEach((v, k) => { headers[k] = v; });
    const writes = method !== 'GET' && method !== 'HEAD';

    const cap = writes ? limit : readLimit;
    if (cap) {
      const r = hit(`${name}${writes ? '' : ':read'}:${clientIp(headers)}`, cap.max, cap.windowMs);
      if (!r.ok) return json(429, { error: 'Troppe richieste: riprova tra poco.' }, { 'Retry-After': String(r.retryAfter) });
    }

    let body;
    let buf = Buffer.alloc(0);
    if (writes) {
      if (Number(headers['content-length']) > maxBody) return json(413, { error: 'Richiesta troppo grande.' });
      buf = Buffer.from(await request.arrayBuffer());
      if (buf.length > maxBody) return json(413, { error: 'Richiesta troppo grande.' });
      if (!raw && buf.length && /json/i.test(headers['content-type'] || '')) {
        try { body = JSON.parse(buf.toString('utf8')); } catch (e) { return json(400, { error: 'Richiesta non valida.' }); }
      }
    }
    const req = Object.assign(Readable.from(buf.length ? [buf] : []), { method, url: url.pathname + url.search, headers, body });

    const res = {
      statusCode: 200, _headers: [], _body: undefined, _done: false,
      setHeader(key, value) {
        const k = String(key).toLowerCase();
        this._headers = this._headers.filter(([n]) => n !== k);
        for (const v of [].concat(value)) this._headers.push([k, String(v)]);
      },
      getHeader(key) {
        const found = this._headers.filter(([n]) => n === String(key).toLowerCase()).map(([, v]) => v);
        return found.length > 1 ? found : found[0];
      },
      end(chunk) { if (chunk != null) this._body = chunk; this._done = true; },
    };

    try { await handler(req, res); } catch (e) {
      console.error(`[${name}]`, e);
      return json(500, { error: 'Errore del server. Riprova tra poco.' });
    }
    if (!res._done) {
      console.error(`[${name}] the handler returned without answering`);
      return json(500, { error: 'Errore del server. Riprova tra poco.' });
    }
    const out = new Headers();
    res._headers.forEach(([k, v]) => out.append(k, v));
    const empty = res._body == null || [204, 205, 304].includes(res.statusCode);
    return new Response(empty ? null : res._body, { status: res.statusCode, headers: out });
  };
}

module.exports = { nodeRoute };
