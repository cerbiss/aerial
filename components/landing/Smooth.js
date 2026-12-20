'use client';
import { useEffect } from 'react';
import { scrollToEl, setLenis } from '../../lib/scroll.js';

// Smooth scrolling (Lenis, loaded after the page is interactive and skipped for reduced motion) and
// the in-page links: every #anchor glides to its section and moves keyboard focus there.
export default function Smooth() {
  useEffect(() => {
    let lenis = null, raf = 0, gone = false;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      import('lenis').then(({ default: Lenis }) => {
        if (gone) return;
        lenis = new Lenis({ duration: 1.15, smoothWheel: true });
        setLenis(lenis);
        const loop = t => { lenis.raf(t); raf = requestAnimationFrame(loop); };
        raf = requestAnimationFrame(loop);
      }).catch(() => { /* native scrolling is fine */ });
    }
    const click = e => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || a.getAttribute('href') === '#') return;
      const el = document.querySelector(a.getAttribute('href'));
      if (!el) return;
      e.preventDefault();
      scrollToEl(el);
      el.focus({ preventScroll: true });   // keyboard users continue from where they jumped (no-op on non-focusable targets)
    };
    document.addEventListener('click', click);
    return () => {
      gone = true;
      document.removeEventListener('click', click);
      cancelAnimationFrame(raf);
      if (lenis) { lenis.destroy(); setLenis(null); }
    };
  }, []);
  return null;
}
