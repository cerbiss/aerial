'use client';
import { useState } from 'react';

const QA = [
  ['I booster usano bot o script?', 'Mai. Ogni partita la gioca una persona. Rifiutiamo gli ordini che chiedono macro o script.'],
  ['Posso non condividere i miei dati di accesso?', 'Sì. Scegli la coda in duo o il coaching. Resti sul tuo account e giochi ogni partita.'],
  ['Posso giocare mentre l’ordine è in corso?', 'Sì. Metti in pausa l’ordine dalla tua dashboard e riprendilo quando hai finito.'],
  ['Su quali piattaforme lavorate?', 'PC, PlayStation, Xbox e Switch, tramite il tuo account Epic Games collegato.'],
  ['E se non arrivate al mio obiettivo?', 'Ti rimborsiamo il prezzo di ogni livello non consegnato, sul metodo di pagamento originale.'],
];

// One answer open at a time; closed answers stay out of the tab order and the screen-reader flow (inert).
export default function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <div className="faq">
      {QA.map(([q, a], i) => (
        <div className={`q${open === i ? ' open' : ''}`} key={q}>
          <button type="button" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>{q}<i className="pm" /></button>
          <div className="a" id={`faq-${i}`} inert={open !== i}><div><p>{a}</p></div></div>
        </div>
      ))}
    </div>
  );
}
