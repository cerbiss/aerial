'use client';
import { useEffect, useRef } from 'react';
import { msg } from '../../lib/i18n.js';
import { onScroll } from '../../lib/scroll.js';
import { useLang } from '../LangProvider.js';

const STEPS = [
  [msg('Scegli l’obiettivo'), msg('Ranghi, playlist ed extra. Il prezzo si aggiorna mentre scegli.')],
  [msg('Ti assegniamo un booster'), msg('Un booster della tua regione prende l’ordine.')],
  [msg('Segui l’ordine'), msg('Nel tuo account vedi a che punto è e scrivi al booster in chat.')],
  [msg('Gioca al nuovo rango'), msg('Confermi che è tutto a posto e l’ordine si chiude. Cambia la password e torna in coda.')],
];

// The four steps light up one after the other while the pinned section scrolls. It writes to the
// elements directly (a CSS variable and a class) so scrolling never re-renders React.
export default function Steps() {
  const { t } = useLang();
  const list = useRef(null);
  useEffect(() => onScroll(() => {
    const ol = list.current, section = document.getElementById('process');
    if (!ol || !section) return;
    const vh = innerHeight, r = section.getBoundingClientRect();
    const prog = Math.min(1, Math.max(0, (-r.top) / (r.height - vh) * 1.08 - 0.04));
    ol.style.setProperty('--p', prog);
    [...ol.querySelectorAll('li')].forEach((li, i) => li.classList.toggle('on', prog > i / 4 + 0.01 || (i === 0 && r.top < vh * 0.3)));
  }), []);
  return (
    <ol className="steps" id="steps" ref={list}>
      <span className="track"><i /></span>
      {STEPS.map(([title, text], i) => <li key={title}><span className="n">{i + 1}</span><h3>{t(title)}</h3><p>{t(text)}</p></li>)}
    </ol>
  );
}
