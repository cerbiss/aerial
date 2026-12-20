// npm run dev:fake  /  npm run start:fake (after npm run build)
// Starts Next.js on 127.0.0.1 with AERIAL_FAKE=1, which makes instrumentation.js install the fake services.
const { spawn } = require('node:child_process');

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const port = process.env.PORT || '3111';
const next = require.resolve('next/dist/bin/next');
const child = spawn(process.execPath, [next, mode, '-p', port, '-H', '127.0.0.1'], {
  stdio: 'inherit',
  env: { ...process.env, AERIAL_FAKE: '1', PORT: port, SITE_URL: `http://127.0.0.1:${port}` },
});
child.on('exit', code => process.exit(code == null ? 0 : code));
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
