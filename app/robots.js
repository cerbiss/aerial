const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');

export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/account', '/accedi', '/grazie', '/annullato'] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
