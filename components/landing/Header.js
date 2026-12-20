'use client';
import { useEffect, useRef, useState } from 'react';
import Mark, { Wordmark } from '../Mark.js';
import { onScroll } from '../../lib/scroll.js';
import { getSession } from '../../lib/session.js';

const LINKS = [['services', 'Servizi'], ['process', 'Come funziona'], ['price', 'Prezzi'], ['coaching', 'Coaching'], ['faq', 'FAQ']];

// The fixed bar: turns solid on scroll, shows how far down the page you are, marks the current section,
// and holds the mobile menu. The account link appears once we know accounts are switched on.
export default function Header() {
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
    getSession().then(a => { if (live && a.enabled) setAcct(a.user ? { text: 'Il mio account', href: '/account' } : { text: 'Accedi', href: '/accedi?next=' + encodeURIComponent('/#price') }); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const key = e => { if (e.key === 'Escape') { setOpen(false); menuBtn.current && menuBtn.current.focus(); } };
    const away = e => { if (bar.current && !bar.current.contains(e.target)) setOpen(false); };
    const wide = matchMedia('(min-width:961px)'), close = () => setOpen(false);
    addEventListener('keydown', key); addEventListener('click', away); wide.addEventListener('change', close);
    return () => { removeEventListener('keydown', key); removeEventListener('click', away); wide.removeEventListener('change', close); };
  }, []);

  const acctLink = (cls) => <a className={cls} href={acct ? acct.href : '/accedi'} data-acct hidden={!acct} onClick={() => setOpen(false)}>{acct ? acct.text : 'Accedi'}</a>;

  return (
    <header className={`bar${solid ? ' solid' : ''}${open ? ' open' : ''}`} id="bar" ref={bar}>
      <a className="brand" href="#hero" aria-label="Aerial, torna su"><Mark id="mk-bar" /><Wordmark /></a>
      <nav className="nav" id="nav" aria-label="Sezioni">
        {LINKS.map(([id, text]) => (
          <a key={id} href={`#${id}`} data-nav={id} className={current === id ? 'on' : undefined} aria-current={current === id ? 'true' : undefined} onClick={() => setOpen(false)}>{text}</a>
        ))}
        {acctLink('acct-m')}
      </nav>
      <div className="bar-end">
        {acctLink('acct')}
        <a className="btn btn-blue" href="#price">Calcola il boost</a>
      </div>
      <button type="button" className="menu-btn" id="menuBtn" ref={menuBtn} aria-label="Menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(o => !o)}><i /></button>
      <i className="bar-progress" id="barp" ref={progress} />
    </header>
  );
}
