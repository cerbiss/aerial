import { Suspense } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import { getT } from '@/lib/messages.js';
import { hrefIn } from '@/lib/i18n.js';
import CanceledMessage, { CanceledText } from '@/components/account/CanceledMessage.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { title: getT(lang)('Pagamento annullato'), robots: { index: false, follow: false } };
}

export default async function Page({ params }) {
  const { lang } = await params;
  return (
    <>
      <SiteHeader />
      <main className="wrap notice">
        <div className="card">
          {/* The wording depends on ?errore, which only the browser knows: until it does, the usual wording. */}
          <Suspense fallback={<CanceledText failed={false} />}>
            <CanceledMessage />
          </Suspense>
          <div className="btns"><a className="btn btn-blue" href={hrefIn(lang)('/#price')}>{getT(lang)('Torna al preventivo')}</a></div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
