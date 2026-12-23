const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');

// The public pages, each with its Italian and English address so search engines show the right one.
export default function sitemap() {
  const now = new Date();
  return ['', '/privacy', '/termini'].flatMap(path => {
    const languages = { it: SITE + path, en: `${SITE}/en${path}` };
    return Object.values(languages).map(url => ({ url, lastModified: now, alternates: { languages } }));
  });
}
