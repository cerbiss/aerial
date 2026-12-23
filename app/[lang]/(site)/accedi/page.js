import { Suspense } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import LoginClient from '@/components/account/LoginClient.js';
import { getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { title: getT(lang)('Accedi'), robots: { index: false, follow: false } };
}

// What the page looks like until the form (which reads the address) is ready: same card, same size.
function LoginSkeleton({ loading }) {
  return (
    <main className="wrap narrow" aria-busy="true">
      <div className="card">
        <span className="skel skel-h1" />
        <span className="skel skel-tabs" />
        <span className="skel skel-field" />
        <span className="skel skel-field" />
        <span className="sr-only" role="status">{loading}</span>
      </div>
    </main>
  );
}

export default async function Page({ params }) {
  const { lang } = await params;
  return (
    <>
      <SiteHeader user={null} />
      <Suspense fallback={<LoginSkeleton loading={getT(lang)('Caricamento…')} />}>
        <LoginClient />
      </Suspense>
      <SiteFooter />
    </>
  );
}
