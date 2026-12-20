// A small fixed-window rate limiter, kept in memory.
//
// Honest limits: on a serverless host every instance has its own counters, so this stops a script
// hammering one warm instance, not a determined distributed attack. It is the cheap first layer.
// The real ones: Supabase Auth rate-limits sign-ins and emails itself, and a Vercel Firewall rate-limit
// rule (Project → Firewall) covers the whole site. Both are listed in the README.

const buckets = new Map();

function hit(key, max, windowMs, now = Date.now()) {
  let b = buckets.get(key);
  if (!b || now >= b.reset) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.count += 1;
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now >= v.reset) buckets.delete(k);
  return { ok: b.count <= max, retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)) };
}

// Vercel sets these headers itself, so a visitor cannot choose their own address.
function clientIp(headers) {
  const raw = headers['x-vercel-forwarded-for'] || headers['x-forwarded-for'] || headers['x-real-ip'] || '';
  return String(raw).split(',')[0].trim() || 'unknown';
}

const reset = () => buckets.clear();

module.exports = { hit, clientIp, reset };
