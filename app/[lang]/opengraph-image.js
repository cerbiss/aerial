import { ImageResponse } from 'next/og';
import { LANGS } from '@/lib/i18n.js';
import { MARK_URL } from '@/lib/logo.js';
import { getT } from '@/lib/messages.js';

// The picture shown when the link is shared (WhatsApp, Discord, Instagram, X). Built once per language at build time.
export const alt = 'Aerial — Rocket League';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const generateStaticParams = () => LANGS.map(lang => ({ lang }));

export default async function Image({ params }) {
  const { lang } = await params;
  const t = getT(lang);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 80, background: '#14171D', color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: 44 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={MARK_URL} width={72} height={72} alt="" />
          <div style={{ display: 'flex', marginLeft: 20 }}>aerial</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 92, lineHeight: 1.05, letterSpacing: -3 }}>{t('Sali di rango, senza grindare')}</div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: 36, color: '#B9C0CC' }}>{t('Boost e coaching per Rocket League, da 1 € a livello')}</div>
        </div>
        <div style={{ display: 'flex', height: 12 }}>
          <div style={{ display: 'flex', width: '50%', background: '#1E63FF' }} />
          <div style={{ display: 'flex', width: '50%', background: '#FF6A1A' }} />
        </div>
      </div>
    ),
    size,
  );
}
