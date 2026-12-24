'use client';
import { useEffect, useRef, useState } from 'react';
import Mark, { Wordmark } from '../Mark.js';
import { onScroll } from '../../lib/scroll.js';
import { getSession } from '../../lib/session.js';
import { msg } from '../../lib/i18n.js';
import { useLang } from '../LangProvider.js';
import { LangSwitch, ThemeToggle } from '../Tools.js';
import { useLanding } from './LandingProvider.js';

const LINKS = [['services', msg('Servizi')], ['process', msg('Come funziona')], ['price', msg('Prezzi')], ['coaching', msg('Coaching')], ['faq', msg('FAQ')]];

// The fixed bar: turns solid on scroll, shows how far down the page you are, marks the current section,
// and holds the mobile menu. Under it, the discount of the streamer link the visitor came from. The account link appears once we know accounts are switched on.
export default function Header() {
  const { lang, t, href } = useLang();
  const { link } = useLanding();
  const bar = useRef(null), progress = useRef(null), menuBtn = useRef(null);
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [acct, setAcct] = useState(null);

  useEffect(() => onScroll(() => {
    const y = scrollY, vh = innerHeight, max = document.documentElement.scrollHeight - vh;
    setSolid(y > 40);
    if (progress.current) progress.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    const secs = document.querySelectorAll('main > section');
    let id = secs[0] ? secs[0].id : '';
    for (const s of secs) if (s.offsetTop <= y + vh * 0.5) id = s.id;
    setCurrent(id);
  }), []);

  useEffect(() => {
    let live = true;
    getSession().then(a => { if (live && a.enabled) setAcct(a.user ? { text: msg('Il mio account'), href: '/account' } : { text: msg('Accedi'), href: '/accedi', next: true }); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const key = e => { if (e.key === 'Escape') { setOpen(false); menuBtn.current && menuBtn.current.focus(); } };
    const away = e => { if (bar.current && !bar.current.contains(e.target)) setOpen(false); };
    const wide = matchMedia('(min-width:961px)'), close = () => setOpen(false);
    addEventListener('keydown', key); addEventListener('click', away); wide.addEventListener('change', close);
    return () => { removeEventListener('keydown', key); removeEventListener('click', away); wide.removeEventListener('change', close); };
  }, []);

  const acctLink = (cls) => <a className={cls} href={href(acct ? acct.href : '/accedi') + (acct && acct.next ? '?next=' + encodeURIComponent(href('/#price')) : '')} data-acct hidden={!acct} onClick={() => setOpen(false)}>{t(acct ? acct.text : 'Accedi')}</a>;

  return (
    <header className={`bar${solid ? ' solid' : ''}${open ? ' open' : ''}`} id="bar" ref={bar}>
      <a className="brand" href="#hero" aria-label={t('Aerial, torna su')}><Mark id="mk-bar" /><Wordmark /></a>
      {link ? <p className="deal" role="status">{link.own ? t('È il tuo link: lo sconto vale per chi lo apre, non per te.') : link.used ? t('Lo sconto di {name} vale solo sul primo ordine, e tu ne hai già fatto uno.', link) : t('Sconto del {pct}% da {name} sul primo ordine', link)}</p> : null}
      <button type="button" className="menu-btn" id="menuBtn" ref={menuBtn} aria-label="Menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(o => !o)}><i /></button>
      <nav className="nav" id="nav" aria-label={t('Sezioni')}>
        {LINKS.map(([id, text]) => (
          <a key={id} href={`#${id}`} data-nav={id} className={current === id ? 'on' : undefined} aria-current={current === id ? 'true' : undefined} onClick={() => setOpen(false)}>{t(text)}</a>
        ))}
        {acctLink('acct-m')}
        <div className="nav-tools"><LangSwitch>{lang === 'en' ? 'Italiano' : 'English'}</LangSwitch><ThemeToggle /></div>
      </nav>
      <div className="bar-end">
        <div className="bar-tools"><LangSwitch /><ThemeToggle /></div>
        {acctLink('acct')}
        <a className="btn btn-blue" href="#price">{t('Calcola il boost')}</a>
      </div>
      <i className="bar-progress" id="barp" ref={progress} />
    </header>
  );
}
