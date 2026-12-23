'use client';
import { useState } from 'react';
import { msg } from '../../lib/i18n.js';
import { useLang } from '../LangProvider.js';

const PAINTS = [[msg('Squadra blu'), '#1E63FF'], [msg('Squadra arancione'), '#FF6A1A'], [msg('Titanio'), '#C9CDD3'], [msg('Grafite'), '#2B2F37'], [msg('Viola'), '#6C4CF5']];

// The paint chooser under the hero. The 3D scene listens for the 'paint' event and repaints the car.
export default function Swatches() {
  const { t } = useLang();
  const [i, setI] = useState(0);
  const pick = n => { setI(n); dispatchEvent(new CustomEvent('paint', { detail: PAINTS[n][1] })); };
  // radio pattern: arrows move the choice, Tab enters on the checked one
  const keys = e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (i + d + PAINTS.length) % PAINTS.length;
    pick(n);
    e.currentTarget.children[n].focus();
  };
  return (
    <div className="config fade-in">
      <div className="swatches" role="radiogroup" aria-label={t('Colore dell’auto')} id="swatches" onKeyDown={keys}>
        {PAINTS.map(([name, c], n) => (
          <button key={c} type="button" className="sw" style={{ '--c': c }} role="radio" aria-checked={n === i} aria-label={t(name)} title={t(name)} tabIndex={n === i ? 0 : -1} onClick={() => pick(n)} />
        ))}
      </div>
      <p className="config-label"><b id="paintName">{t(PAINTS[i][0])}</b><span>{t('Trascina per ruotare, tocca per saltare')}</span></p>
    </div>
  );
}
