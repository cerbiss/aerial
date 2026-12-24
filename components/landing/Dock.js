'use client';
import { useEffect, useState } from 'react';
import { onScroll } from '../../lib/scroll.js';
import { useLang } from '../LangProvider.js';
import { useLanding } from './LandingProvider.js';

// The floating quote bar at the bottom: shown once the hero is gone, hidden while the calculator or the
// closing card (which show the same quote) are on screen, or while LinkNotice is asking its question there.
export default function Dock() {
  const { quote, deal } = useLanding();
  const { t } = useLang();
  const [due, setShow] = useState(false), show = due && !(deal && deal.ask);
  useEffect(() => onScroll(() => {
    const vh = innerHeight, hero = document.getElementById('hero'), price = document.getElementById('price'), cta = document.getElementById('cta');
    if (!hero || !price || !cta) return;
    const pr = price.getBoundingClientRect();
    setShow(hero.getBoundingClientRect().bottom < vh * 0.4 && !(pr.top < vh * 0.85 && pr.bottom > vh * 0.15) && cta.getBoundingClientRect().top > vh * 0.8);
  }), []);
  return (
    <div className={`dock${show ? ' show' : ''}`} id="dock" inert={!show}>
      <div className="dock-q"><span id="dockRoute">{quote.route}</span><b id="dockPrice">{quote.price}</b></div>
      <a className="btn btn-blue" href="#price"><span className="wide-only">{t('Vedi il preventivo')}</span><span className="slim-only">{t('Preventivo')}</span></a>
    </div>
  );
}
