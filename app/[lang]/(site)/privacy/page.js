import SiteHeader from '@/components/SiteHeader.js';
import SiteFooter from '@/components/SiteFooter.js';
import PrivacyIt from '@/components/legal/PrivacyIt.js';
import PrivacyEn from '@/components/legal/PrivacyEn.js';
import { alternates, getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  const t = getT(lang);
  return { title: t('Informativa sulla privacy'), description: t('Quali dati raccoglie Aerial, perché, con chi li condivide e come puoi esercitare i tuoi diritti.'), alternates: alternates(lang, '/privacy') };
}

export default async function Page({ params }) {
  const { lang } = await params;
  return (
    <>
      <SiteHeader />
      <main className="legal">
        <article className="card">{lang === 'en' ? <PrivacyEn /> : <PrivacyIt />}</article>
      </main>
      <SiteFooter />
    </>
  );
}
