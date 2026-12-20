import './account.css';
import Toaster from '../../components/Toaster.js';

// Everything outside the home page: login, account, admin, thank-you, privacy, terms.
// The home page has its own stylesheet (landing.css); the two never load together.
export default function SiteLayout({ children }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}
