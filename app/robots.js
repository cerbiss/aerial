const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');
const PRIVATE = ['/admin', '/account', '/accedi', '/grazie', '/annullato'];

export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', ...PRIVATE, ...PRIVATE.map(p => `/en${p}`)] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
