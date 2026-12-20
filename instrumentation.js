// Runs once when the server starts. With AERIAL_FAKE=1 (npm run dev:fake) it swaps Supabase, Stripe and
// PayPal for in-memory fakes. The path is built at run time so the bundler never includes the fakes in a build.
export async function register() {
  if (process.env.AERIAL_FAKE !== '1' || process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { createRequire } = await import('node:module');
  const { join } = await import('node:path');
  createRequire(join(process.cwd(), 'package.json'))(join(process.cwd(), 'scripts', 'fake-world.js')).installFake();
}
