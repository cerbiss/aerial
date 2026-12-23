import ThanksClient from '@/components/account/ThanksClient.js';
import { getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { title: getT(lang)('Ordine ricevuto'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <ThanksClient />;
}
