'use client';
import { useEffect, useRef } from 'react';

// Starts the 3D car after the page has loaded, so the first paint never waits for it. Until the car is ready
// (or when it cannot run: no WebGL, data saver, slow connection) the hero shows a photo of the same car.
// The three.js code is its own chunk: nothing of it downloads before this effect asks for it.
export default function SceneLoader() {
  const host = useRef(null);
  useEffect(() => {
    const html = document.documentElement, el = host.current;
    const net = navigator.connection;
    if (net && (net.saveData || /(^|-)2g$/.test(net.effectiveType || ''))) { html.classList.add('no3d'); return undefined; }

    let gone = false, dispose = null, idle = 0, timer = 0;
    const start = async () => {
      if (gone) return;
      fetch('/octane.glb', { credentials: 'same-origin' }).catch(() => {});      // warm the cache while the code loads
      const canvas = document.createElement('canvas');
      canvas.id = 'scene'; canvas.setAttribute('aria-hidden', 'true');
      el.appendChild(canvas);
      try {
        const { startScene } = await import('./scene.js');
        if (gone) { canvas.remove(); return; }
        dispose = startScene({
          canvas,
          onReady: () => html.classList.add('car-live'),
          onFail: () => { html.classList.add('no3d'); canvas.remove(); },
        });
      } catch (e) { html.classList.add('no3d'); canvas.remove(); }
    };
    const go = () => { if ('requestIdleCallback' in window) idle = requestIdleCallback(start, { timeout: 1500 }); else timer = setTimeout(start, 300); };
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });

    return () => {
      gone = true;
      removeEventListener('load', go);
      if (idle) cancelIdleCallback(idle);
      clearTimeout(timer);
      if (dispose) dispose();
      el.replaceChildren();
      html.classList.remove('car-live', 'no3d');
    };
  }, []);
  return <div className="stage-host" ref={host} aria-hidden="true" />;
}
