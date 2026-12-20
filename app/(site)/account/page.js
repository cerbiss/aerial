import AccountClient from '@/components/account/AccountClient.js';

export const metadata = { title: 'Il mio account', robots: { index: false, follow: false } };

export default function Page() {
  return <AccountClient />;
}
