import { Suspense } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import CanceledMessage, { CanceledText } from '@/components/account/CanceledMessage.js';

export const metadata = { title: 'Pagamento annullato', robots: { index: false, follow: false } };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main className="wrap notice">
        <div className="card">
          {/* The wording depends on ?errore, which only the browser knows: until it does, the usual wording. */}
          <Suspense fallback={<CanceledText failed={false} />}>
            <CanceledMessage />
          </Suspense>
          <div className="btns"><a className="btn btn-blue" href="/#price">Torna al preventivo</a></div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
