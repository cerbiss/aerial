'use client';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { useSession } from '@/lib/client.js';

// Where the payment pages send the customer after the money is held. The link to the orders only
// makes sense for someone who has an account and is signed in.
export default function ThanksClient() {
  const [session] = useSession();
  return (
    <>
      <SiteHeader user={session.user} pending={session.loading} />
      <main className="wrap notice">
        <div className="card">
          <div className="ok" aria-hidden="true">✓</div>
          <h1>Ordine ricevuto</h1>
          <p>L’importo è solo bloccato: non ti addebitiamo nulla finché un booster o un coach non accetta l’ordine.</p>
          <ol>
            <li>Ti scriviamo all’email che hai indicato per organizzare l’ordine.</li>
            <li>Quando qualcuno accetta, l’importo viene addebitato.</li>
            <li>Se nessuno accetta, il blocco si annulla e non paghi niente.</li>
          </ol>
          <p>Non ti chiederemo mai la password per email o in chat senza prima esserci sentiti.</p>
          <div className="btns">
            <a className="btn btn-blue" href="/">Torna ad Aerial</a>
            {session.user ? <a className="btn" href="/account">Vedi i miei ordini</a> : null}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
