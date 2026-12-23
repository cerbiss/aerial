'use client';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { useSession } from '@/lib/client.js';
import { useLang } from '@/components/LangProvider.js';
import Confetti from './Confetti.js';

// Where the payment pages send the customer after the money is held. The link to the orders only
// makes sense for someone who has an account and is signed in.
export default function ThanksClient() {
  const [session] = useSession();
  const { t, href } = useLang();
  return (
    <>
      <SiteHeader user={session.user} pending={session.loading} />
      <main className="wrap notice">
        <div className="card">
          <div className="ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path pathLength="1" d="M5.5 12.6l4.3 4.3 8.7-9.4" /></svg><Confetti /></div>
          <h1>{t('Ordine ricevuto')}</h1>
          <p>{t('L’importo è solo bloccato: non ti addebitiamo nulla finché un booster o un coach non accetta l’ordine.')}</p>
          <ol>
            <li>{t('Ti scriviamo all’email che hai indicato per organizzare l’ordine.')}</li>
            <li>{t('Quando qualcuno accetta, l’importo viene addebitato.')}</li>
            <li>{t('Se nessuno accetta, il blocco si annulla e non paghi niente.')}</li>
          </ol>
          <p>{t('Non ti chiederemo mai la password per email o in chat.')}</p>
          <div className="btns">
            {session.user ? <a className="btn btn-blue" href={href('/account')}>{t('Segui il tuo ordine')}</a> : null}
            <a className={session.user ? 'btn' : 'btn btn-blue'} href={href('/')}>{t('Torna ad Aerial')}</a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
