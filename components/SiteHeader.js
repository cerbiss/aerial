'use client';
import Mark, { Wordmark } from './Mark.js';
import { logout, useSession } from '../lib/client.js';
import { useLang } from './LangProvider.js';
import { LangSwitch, ThemeToggle } from './Tools.js';

// The top bar of every page outside the home page. Pass `user` when the page already knows it
// (account, admin); leave it out and the bar asks the server itself (privacy, terms, thank-you).
// `pending` means the page is still finding out who is signed in: the bar shows no sign-in or
// account links until it knows, so a signed-in visitor never sees "Accedi" flash by.
export default function SiteHeader({ current, user, pending = false }) {
  const { t, href } = useLang();
  const known = user !== undefined;
  const [session] = useSession({ skip: known });
  const me = known ? user : session.user;
  const waiting = pending || (!known && session.loading);
  const here = name => (current === name ? { 'aria-current': 'page' } : {});
  return (
    <header className="top">
      <a className="brand" href={href('/')} aria-label="Aerial, home"><Mark id="mc" className="" /><Wordmark /></a>
      <nav aria-label="Account" aria-busy={waiting || undefined}>
        <a href={href('/')}>{t('Sito')}</a>
        {waiting ? null : me ? (
          <>
            <a href={href('/account')} {...here('account')}>{t('Il mio account')}</a>
            {me.role === 'admin' && <a href={href('/admin')} {...here('admin')}>Admin</a>}
            <button type="button" onClick={logout}>{t('Esci')}</button>
          </>
        ) : (
          <a className="keep" href={href('/accedi')}>{t('Accedi')}</a>
        )}
        <LangSwitch /><ThemeToggle />
      </nav>
    </header>
  );
}
