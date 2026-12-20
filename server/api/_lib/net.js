// fetch with a deadline. A slow Supabase, Stripe or PayPal must not hold a request open until the
// platform kills the function: after `ms` the call fails and the caller's own error handling answers.
// `fetch` is looked up on every call so the tests can replace it.
const timedFetch = (url, init = {}, ms = 10000) => fetch(url, { ...init, signal: init.signal || AbortSignal.timeout(ms) });

module.exports = { timedFetch };
