import { Archivo } from 'next/font/google';

// Self-hosted by Next at build time: no request to Google, preloaded, and a size-matched fallback
// font while it loads so the text does not jump. wdth is the width axis the headlines use.
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], display: 'swap', variable: '--font-archivo' });

const SITE = (process.env.SITE_URL || 'https://aerialrl.vercel.app').replace(/\/+$/, '');

export const metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'Aerial — Boost e coaching per Rocket League', template: '%s — Aerial' },
  description: 'Boost di rango, partite in duo e coaching con giocatori Gran Campione e Leggenda Supersonica. Ogni partita tracciata in diretta.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    type: 'website', locale: 'it_IT', siteName: 'Aerial',
    title: 'Aerial — Boost e coaching per Rocket League',
    description: 'Boost di rango, partite in duo e coaching con giocatori Gran Campione e Leggenda Supersonica.',
  },
};

export const viewport = { themeColor: '#EEF0F3', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="it" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
