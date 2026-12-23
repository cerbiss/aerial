'use client';
import { useRef } from 'react';

// A card that leans a few degrees towards the pointer, like a panel in the same space as the car. Only with a
// mouse and only when motion is welcome; it writes one transform, so nothing around it moves.
const MAX = 3.5;

export default function Tilt({ className, children }) {
  const ref = useRef(null), frame = useRef(0);
  const move = e => {
    if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (clientX - r.left) / r.width - 0.5, y = (clientY - r.top) / r.height - 0.5;
      el.style.transform = `perspective(900px) rotateX(${(-y * MAX * 2).toFixed(2)}deg) rotateY(${(x * MAX * 2).toFixed(2)}deg)`;
    });
  };
  const rest = () => { cancelAnimationFrame(frame.current); if (ref.current) ref.current.style.transform = ''; };
  return <article className={className} ref={ref} onPointerMove={move} onPointerLeave={rest}>{children}</article>;
}
