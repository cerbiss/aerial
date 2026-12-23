export default function manifest() {
  return {
    name: 'Aerial — Boost e coaching per Rocket League',
    short_name: 'Aerial',
    lang: 'it',
    start_url: '/',
    display: 'standalone',
    background_color: '#EEF0F3',
    theme_color: '#EEF0F3',
    icons: [
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png' },
    ],
  };
}
