import { ImageResponse } from 'next/og';
import { MARK_URL } from '../lib/logo.js';

// The icon used when the site is added to a phone's home screen.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#14171D' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MARK_URL} width={132} height={132} alt="" />
      </div>
    ),
    size,
  );
}
