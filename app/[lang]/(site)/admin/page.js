import AdminClient from '@/components/account/AdminClient.js';
import { getT } from '@/lib/messages.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { title: getT(lang)('Admin'), robots: { index: false, follow: false } };
}

export default function Page() {
  return <AdminClient />;
}
