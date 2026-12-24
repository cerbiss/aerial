// What the real Stripe would object to in a request, for the fakes: a parameter it does not have (or no longer has), or
// no API version. A fake that accepts everything once hid a dropped parameter until a real order failed.
// stripe-params.json lists the names in Stripe's own description of its API (github.com/stripe/openapi).
const KNOWN = require('./stripe-params.json');

// → the error message, or null when there is nothing to object to (or it is not a call to Stripe)
function stripeSays(url, init = {}) {
  const u = new URL(url);
  if (u.host !== 'api.stripe.com') return null;
  if ((init.headers || {})['Stripe-Version'] !== KNOWN.version) return `This code was checked against API version ${KNOWN.version}, not ${(init.headers || {})['Stripe-Version']}.`;
  const allowed = KNOWN[`${init.method || 'GET'} ${u.pathname}`];
  if (!allowed) return null;
  for (const [name, value] of new URLSearchParams(String(init.body || ''))) {
    const [top, second] = name.replace(/\]/g, '').split('[');
    if (!allowed.includes(top)) return `Received unknown parameter: ${name}`;
    if (top === 'allowed_payment_method_types' && !KNOWN[top].includes(value)) return `Invalid ${name}: must be one of the known payment methods, not ${value}`;
    if (top === 'payment_intent_data' && !KNOWN.payment_intent_data.includes(second)) return `Received unknown parameter: ${name}`;
  }
  return null;
}

module.exports = { stripeSays };
