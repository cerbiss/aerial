'use client';
import { useEffect, useState } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { useSession } from '@/lib/client.js';
import { useLang } from '@/components/LangProvider.js';
import Confetti from './Confetti.js';

// Where the payment pages send the customer after paying. The link to the orders only
// makes sense for someone who has an account and is signed in.
export default function ThanksClient() {
  const [session] = useSession();
  const { t, href } = useLang();
  const [waiting, setWaiting] = useState(false);          // ?attesa: PayPal took the approval but has not confirmed the money yet
  useEffect(() => { setWaiting(new URLSearchParams(location.search).has('attesa')); }, []);
  return (
    <>
      <SiteHeader user={session.user} pending={session.loading} />
      <main className="wrap notice">
        {waiting ? (
          <div className="card">
            <h1>{t('Stiamo verificando il pagamento')}</h1>
            <p>{t('PayPal non ha ancora confermato. Non pagare di nuovo: appena arriva la conferma, l’ordine risulta pagato nel tuo account.')}</p>
            <div className="btns"><a className="btn btn-blue" href={href('/account')}>{t('Vedi i miei ordini')}</a></div>
          </div>
        ) : (
          <div className="card">
            <div className="ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path pathLength="1" d="M5.5 12.6l4.3 4.3 8.7-9.4" /></svg><Confetti /></div>
            <h1>{t('Ordine ricevuto')}</h1>
            <p>{t('Il pagamento è andato a buon fine. Ecco cosa succede adesso.')}</p>
            <ol>
              <li>{t('Assegniamo un booster o un coach: lo vedi nel tuo account.')}</li>
              <li>{t('Da lì segui l’ordine e gli scrivi in chat.')}</li>
              <li>{t('Quando ha finito, confermi tu che è tutto a posto.')}</li>
            </ol>
            <p>{t('Se non troviamo nessuno per il tuo ordine, ti rimborsiamo tutto.')}</p>
            <p>{t('Non ti chiederemo mai la password per email o in chat.')}</p>
            <div className="btns">
              {session.user ? <a className="btn btn-blue" href={href('/account')}>{t('Segui il tuo ordine')}</a> : null}
              <a className={session.user ? 'btn' : 'btn btn-blue'} href={href('/')}>{t('Torna ad Aerial')}</a>
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
