import AccountClient from '@/components/account/AccountClient.js';
import { getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { title: getT(lang)('Il mio account'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <AccountClient />;
}
