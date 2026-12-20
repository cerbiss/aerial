'use client';
import Mark, { Wordmark } from './Mark.js';
import { logout, useSession } from '../lib/client.js';

// The top bar of every page outside the home page. Pass `user` when the page already knows it
// (account, admin); leave it out and the bar asks the server itself (privacy, terms, thank-you).
export default function SiteHeader({ current, user }) {
  const known = user !== undefined;
  const [session] = useSession({ skip: known });
  const me = known ? user : session.user;
  const here = name => (current === name ? { 'aria-current': 'page' } : {});
  return (
    <header className="top">
      <a className="brand" href="/" aria-label="Aerial, home"><Mark id="mc" className="" /><Wordmark /></a>
      <nav aria-label="Account">
        <a href="/">Sito</a>
        {me ? (
          <>
            <a href="/account" {...here('account')}>Il mio account</a>
            {me.role === 'admin' && <a href="/admin" {...here('admin')}>Admin</a>}
            <button type="button" onClick={logout}>Esci</button>
          </>
        ) : (
          <a href="/accedi">Accedi</a>
        )}
      </nav>
    </header>
  );
}
