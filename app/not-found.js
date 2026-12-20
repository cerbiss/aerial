import Fallback from '../components/Fallback.js';

export const metadata = { title: 'Pagina non trovata', robots: { index: false } };

// Its own small styles live in <Fallback>: a stylesheet imported here would be loaded on every page.
export default function NotFound() {
  return (
    <Fallback title="Pagina non trovata" text="Questo indirizzo non esiste, o è stato spostato.">
      <a className="fb-btn" href="/">Torna alla home</a>
    </Fallback>
  );
}
