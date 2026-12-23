'use client';
import { useState } from 'react';
import { QA } from '../../lib/faq.js';
import { useLang } from '../LangProvider.js';

// One answer open at a time; closed answers stay out of the tab order and the screen-reader flow (inert).
export default function Faq() {
  const { t } = useLang();
  const [open, setOpen] = useState(0);
  return (
    <div className="faq">
      {QA.map(([q, a], i) => (
        <div className={`q${open === i ? ' open' : ''}`} key={q}>
          <button type="button" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>{t(q)}<i className="pm" /></button>
          <div className="a" id={`faq-${i}`} inert={open !== i}><div><p>{t(a)}</p></div></div>
        </div>
      ))}
    </div>
  );
}
