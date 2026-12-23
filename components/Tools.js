'use client';
import { useEffect } from 'react';
import { emailLink } from '../lib/link.js';
import { useLang } from './LangProvider.js';

const COLOR = { light: '#EEF0F3', dark: '#0F1216' };   // the browser's own bar, same as --studio
const chosen = () => { try { return localStorage.getItem('aerial-theme'); } catch (e) { return null; } };

function show(theme) {
  const html = document.documentElement;
  html.setAttribute('data-switching', '');      // no transitions while the colours change (see theme.css)
  html.setAttribute('data-theme', theme);
  requestAnimationFrame(() => requestAnimationFrame(() => html.removeAttribute('data-switching')));
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', COLOR[theme]));
  dispatchEvent(new CustomEvent('theme', { detail: theme }));   // the 3D scene relights the car
}

// Light or dark. Until the visitor presses it the page follows the device, even if that changes while it is open.
export function ThemeToggle() {
  const { t } = useLang();
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => { if (!chosen()) show(dark.matches ? 'dark' : 'light'); };
    if (chosen()) show(document.documentElement.getAttribute('data-theme'));
    dark.addEventListener('change', follow);
    return () => dark.removeEventListener('change', follow);
  }, []);
  const flip = () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('aerial-theme', next); } catch (e) { /* private mode: it lasts for this page */ }
    show(next);
  };
  return (
    <button type="button" className="tool theme-tool" onClick={flip} aria-label={t('Cambia tema: chiaro o scuro')} title={t('Cambia tema: chiaro o scuro')}>
      <svg className="i-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>
      <svg className="i-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" /></svg>
    </button>
  );
}

// The same page in the other language. The plain href is that language's home page, for when scripts are off.
export function LangSwitch({ className = 'tool lang-tool', children }) {
  const { lang } = useLang();
  const other = lang === 'en' ? 'it' : 'en';
  const go = e => {
    try { localStorage.setItem('aerial-lang', other); } catch (x) { /* private mode */ }
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const bare = location.pathname.replace(/^\/en(?=\/|$)/, '') || '/';
    const query = new URLSearchParams(location.search);
    query.delete('lang');
    const search = query.size ? `?${query}` : '';
    location.href = (other === 'en' ? `/en${bare === '/' ? '' : bare}` : bare) + search + (location.hash || emailLink.hash);
  };
  return (
    <a className={className} href={other === 'en' ? '/en' : '/'} hrefLang={other} lang={other} onClick={go}
      aria-label={children ? undefined : other === 'en' ? 'Read this page in English' : 'Leggi questa pagina in italiano'}>
      {children || other.toUpperCase()}
    </a>
  );
}
