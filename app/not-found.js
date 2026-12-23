import { archivo } from '../lib/font.js';
import { THEME_BOOT } from '../lib/boot.js';
import Fallback from '../components/Fallback.js';

export const metadata = { title: 'Pagina non trovata — Aerial', robots: { index: false } };

// An address that does not exist belongs to neither language, so this page speaks both.
// Its own small styles live in <Fallback>: a stylesheet imported here would be loaded on every page.
export default function NotFound() {
  return (
    <html lang="it" className={archivo.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body style={{ margin: 0 }}>
        <Fallback title="Pagina non trovata" text="Questo indirizzo non esiste, o è stato spostato.">
          <p lang="en">This page does not exist, or it has moved.</p>
          <a className="fb-btn" href="/">Torna alla home</a>{' '}
          <a className="fb-btn fb-line" href="/en" lang="en">English home</a>
        </Fallback>
      </body>
    </html>
  );
}
