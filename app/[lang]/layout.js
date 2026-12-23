import { archivo } from '@/lib/font.js';
import { LANG_BOOT, THEME_BOOT } from '@/lib/boot.js';
import { LANGS } from '@/lib/i18n.js';
import { dictOf, getT } from '@/lib/messages.js';
import LangProvider from '@/components/LangProvider.js';
import './theme.css';

// The root of every page, once per language. Italian is served at / and English at /en (see next.config.mjs).
export const dynamicParams = false;      // any other first segment is a 404
export const generateStaticParams = () => LANGS.map(lang => ({ lang }));

const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');

export async function generateMetadata({ params }) {
  const { lang } = await params;
  const t = getT(lang);
  const title = t('Aerial — Boost e coaching per Rocket League');
  const description = t('Boost di rango, partite in duo e coaching con giocatori Gran Campione e Leggenda Supersonica. Quello che non consegniamo te lo rimborsiamo.');
  return {
    metadataBase: new URL(SITE),
    title: { default: title, template: '%s — Aerial' },
    description,
    icons: { icon: '/favicon.svg' },
    openGraph: { type: 'website', locale: lang === 'en' ? 'en_GB' : 'it_IT', siteName: 'Aerial', title, description },
    twitter: { card: 'summary_large_image' },
  };
}

export const viewport = {
  width: 'device-width', initialScale: 1,
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#EEF0F3' }, { media: '(prefers-color-scheme: dark)', color: '#0F1216' }],
};

export default async function RootLayout({ children, params }) {
  const { lang } = await params;
  return (
    // the scripts in <head> add data-theme (and data-foreign) before React starts: that difference is expected
    <html lang={lang} className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT + LANG_BOOT }} />
      </head>
      <body>
        <LangProvider lang={lang} dict={dictOf(lang)}>{children}</LangProvider>
      </body>
    </html>
  );
}
