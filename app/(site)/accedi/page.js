import { Suspense } from 'react';
import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import LoginClient from '@/components/account/LoginClient.js';

export const metadata = { title: 'Accedi', robots: { index: false, follow: false } };

// What the page looks like until the form (which reads the address) is ready: same card, same size.
function LoginSkeleton() {
  return (
    <main className="wrap narrow" aria-busy="true">
      <div className="card">
        <span className="skel skel-h1" />
        <span className="skel skel-tabs" />
        <span className="skel skel-field" />
        <span className="skel skel-field" />
        <span className="sr-only" role="status">Caricamento…</span>
      </div>
    </main>
  );
}

export default function Page() {
  return (
    <>
      <SiteHeader user={null} />
      <Suspense fallback={<LoginSkeleton />}>
        <LoginClient />
      </Suspense>
      <SiteFooter />
    </>
  );
}
