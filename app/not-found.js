import './(site)/account.css';
import SiteHeader from '../components/SiteHeader.js';
import SiteFooter from '../components/SiteFooter.js';

export const metadata = { title: 'Pagina non trovata', robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="wrap narrow">
        <div className="card">
          <h1>Pagina non trovata</h1>
          <p className="muted">Questo indirizzo non esiste, o è stato spostato.</p>
          <p><a className="btn" href="/">Torna alla home</a></p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
