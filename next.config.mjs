// Security headers, caching and image formats. Everything else is the Next.js default.
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self)' },
];
const forever = 'public, max-age=31536000, immutable';

// Content Security Policy: the page may only load code, images, fonts and data from itself. 'unsafe-inline' is
// needed for the small inline scripts and styles Next.js emits (a nonce would force every page to render per
// request, which would cost the speed this setup is for); 'wasm-unsafe-eval' lets the 3D model's geometry
// decoder run; blob: and data: are the textures inside the model. Production only: the dev server needs eval.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
if (process.env.NODE_ENV === 'production') security.push({ key: 'Content-Security-Policy', value: csp });

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  reactStrictMode: true,
  // the car photo never changes without a new file name: let the image optimizer's copies live a month
  images: { formats: ['image/avif', 'image/webp'], minimumCacheTTL: 2678400 },
  async headers() {
    return [
      { source: '/:path*', headers: security },
      { source: '/octane.glb', headers: [{ key: 'Content-Type', value: 'model/gltf-binary' }, { key: 'Cache-Control', value: forever }] },
      { source: '/favicon.svg', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      // account pages: never indexed, never framed, never cached
      { source: '/(admin|account|accedi)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};
