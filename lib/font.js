import { Archivo } from 'next/font/google';

// Self-hosted by Next at build time: no request to Google, preloaded, and a size-matched fallback
// font while it loads so the text does not jump. wdth is the width axis the headlines use.
export const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], display: 'swap', variable: '--font-archivo' });
