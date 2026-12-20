import AdminClient from '@/components/account/AdminClient.js';

export const metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function Page() {
  return <AdminClient />;
}
