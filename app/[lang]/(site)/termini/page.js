import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import TermsIt from '@/components/legal/TermsIt.js';
import TermsEn from '@/components/legal/TermsEn.js';
import { alternates, getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  const t = getT(lang);
  return { title: t('Termini e condizioni'), description: t('Come funzionano gli ordini su Aerial: pagamento, rimborsi, diritto di recesso, regole e rischi.'), alternates: alternates(lang, '/termini') };
}

export default async function Page({ params }) {
  const { lang } = await params;
  return (
    <>
      <SiteHeader />
      <main className="legal">
        <article className="card">{lang === 'en' ? <TermsEn /> : <TermsIt />}</article>
      </main>
      <SiteFooter />
    </>
  );
}
