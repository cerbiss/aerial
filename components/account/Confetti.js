'use client';
import { useEffect, useRef } from 'react';

// One small burst in the two team colours when a payment goes through, once per order: coming back to the
// page or reloading it stays quiet. Nothing at all for visitors who prefer less motion.
const COLORS = ['#1E63FF', '#FF6A1A', '#8DB1FF', '#FFB588'];

export default function Confetti() {
  const ref = useRef(null);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const order = query.get('ordine') || query.get('pagamento');
    if (!order || query.has('attesa') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    try {
      if (sessionStorage.getItem('aerial-thanked') === order) return;
      sessionStorage.setItem('aerial-thanked', order);
    } catch (e) { /* private mode */ }
    for (let i = 0; i < 26; i++) {
      const bit = document.createElement('i');
      bit.style.background = COLORS[i % COLORS.length];
      ref.current.appendChild(bit);
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, far = 70 + Math.random() * 110;
      const x = Math.cos(angle) * far, y = Math.sin(angle) * far, turn = (Math.random() - 0.5) * 720;
      // up and out quickly, then down with gravity
      bit.animate([
        { transform: 'translate(0,0) rotate(0) scale(.4)', opacity: 1, easing: 'cubic-bezier(.1,.7,.3,1)' },
        { transform: `translate(${x}px,${y}px) rotate(${turn * 0.6}deg) scale(1)`, opacity: 1, offset: 0.45, easing: 'cubic-bezier(.5,0,.9,.6)' },
        { transform: `translate(${x * 1.25}px,${y + 190}px) rotate(${turn}deg) scale(.9)`, opacity: 0 },
      ], { duration: 1300 + Math.random() * 500, delay: 260, fill: 'both' }).onfinish = () => bit.remove();
    }
  }, []);
  return <span className="confetti" ref={ref} />;
}
