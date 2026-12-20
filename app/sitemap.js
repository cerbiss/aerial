const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');

export default function sitemap() {
  const now = new Date();
  return ['', '/privacy', '/termini'].map(path => ({ url: SITE + path, lastModified: now }));
}
