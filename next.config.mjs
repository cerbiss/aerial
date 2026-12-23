// Security headers, caching and image formats. Everything else is the Next.js default.
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // the browser may only ever talk to this site over https (two years); it ignores this on http://localhost
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  // no other site's page can hold a reference to this one's window, or read its responses as a resource
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=(), payment=(self)' },
];
const PAGES = 'accedi|account|admin|annullato|grazie|privacy|termini';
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
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // every request this page makes goes over https; only on Vercel (a production build tried on http://localhost must still load)
  ...(process.env.VERCEL ? ['upgrade-insecure-requests'] : []),
].join('; ');
if (process.env.NODE_ENV === 'production') security.push({ key: 'Content-Security-Policy', value: csp });

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  reactStrictMode: true,
  // the car photo never changes without a new file name: let the image optimizer's copies live a month
  images: { formats: ['image/avif', 'image/webp'], minimumCacheTTL: 2678400 },
  // Every page exists once per language under app/[lang]. Italian keeps the addresses it always had (/, /accedi…),
  // English is /en, /en/accedi…; /it/… is only the internal name, so it sends visitors to the real address.
  async rewrites() {
    return { beforeFiles: [{ source: '/', destination: '/it' }, { source: `/:page(${PAGES})`, destination: '/it/:page' }, { source: '/r/:slug', destination: '/it/r/:slug' }] };
  },
  async redirects() {
    return [{ source: '/it', destination: '/', permanent: true }, { source: `/it/:page(${PAGES})`, destination: '/:page', permanent: true }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: security },
      { source: '/octane.glb', headers: [{ key: 'Content-Type', value: 'model/gltf-binary' }, { key: 'Cache-Control', value: forever }] },
      { source: '/favicon.svg', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }] },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      // account pages: never indexed, never framed, never cached
      { source: '/:lang(en)?/:page(admin|account|accedi)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'no-store' }] },
    ];
  },
};
