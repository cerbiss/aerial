'use client';
import { useLang } from './LangProvider.js';

// Links every page outside the home page ends with (the home page has its own footer).
export default function SiteFooter() {
  const { t, href } = useLang();
  return (
    <footer className="site-foot">
      <a href={href('/privacy')}>Privacy</a>
      <a href={href('/termini')}>{t('Termini')}</a>
      <a href={href('/')}>Aerial</a>
    </footer>
  );
}
