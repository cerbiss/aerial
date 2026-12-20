'use client';
import { useEffect, useRef, useState } from 'react';
import { Words } from './Words.js';

// A headline that rises when it scrolls into view (the closing section's title).
export function ViewHeadline({ text, id }) {
  const ref = useRef(null);
  const [armed, setArmed] = useState(false);       // hidden only once the script runs, so it never stays invisible without it
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    setArmed(true);
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && setSeen(true)), { threshold: 0.4 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <h2 ref={ref} id={id} className={`split${armed ? ' view' : ''}${seen ? ' on' : ''}`} aria-label={text}><Words text={text} /></h2>;
}
