// The Aerial mark as a data URL, for the generated icon and share images (next/og cannot use the React <Mark>).
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="480" height="480">
<defs><mask id="c" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/>
<path d="M-2 40C10 30 22 20 38 12" stroke="#000" stroke-width="4.8" fill="none" stroke-linecap="round"/></mask></defs>
<path mask="url(#c)" fill="#ffffff" d="M22 4 42 46H29.4L22 33 14.6 46H2z"/><circle cx="41" cy="9.5" r="5.2" fill="#FF6A1A"/></svg>`;

export const MARK_URL = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
