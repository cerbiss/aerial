'use client';
import { useEffect, useRef, useState } from 'react';
import { BUNDLE, MAX_RANK, PLAYLISTS, RANKS, TIER_LETTERS, money, useLanding } from './LandingProvider.js';

const GOALS = [['next', 'Rango successivo'], [12, 'Diamante'], [15, 'Campione'], [18, 'Gran Campione'], [21, 'SSL']];
const OPTIONS = [
  ['duo', 'Gioca con il booster', 'Duo sul tuo account. +35%'],
  ['prio', 'Priorità', 'Parte per primo, finisce circa il 25% prima. +20%'],
  ['stream', 'Diretta', 'Guarda ogni partita in tempo reale. +10%'],
];

// The amount counts up to the new price instead of jumping. The text node is written once by React and
// then only touched here, so a re-render never flashes the final value first.
function Amount({ value }) {
  const ref = useRef(null), shown = useRef(value);
  const [first] = useState(() => money(value));
  useEffect(() => {
    const el = ref.current, from = shown.current, t0 = performance.now();
    const dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280;
    let id;
    const step = now => {
      const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      shown.current = from + (value - from) * e;
      el.textContent = money(shown.current);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return (
    <>
      <span className="amount" id="amount" ref={ref} aria-hidden="true">{first}</span>
      <span className="sr-only" aria-live="polite">{money(value)}</span>
    </>
  );
}

function RankField({ id, label, value, onChange, lessLabel, moreLabel }) {
  const r = RANKS[value];
  return (
    <>
      <div className="field-top"><label htmlFor={id}>{label}</label><span className="rank"><i className="gem" style={{ '--c1': r.c1, '--c2': r.c2 }} /><span>{r.label}</span></span></div>
      <div className="slider-row">
        <button type="button" className="step" aria-label={lessLabel} onClick={() => onChange(value - 1)}>−</button>
        <div className="slider">
          <input id={id} type="range" min="0" max={MAX_RANK} value={value} aria-valuetext={r.label} style={{ '--pct': `${(value / MAX_RANK) * 100}%` }} onChange={e => onChange(+e.target.value)} />
        </div>
        <button type="button" className="step" aria-label={moreLabel} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </>
  );
}

export default function Calculator() {
  const { s, quote, actions, openCheckout } = useLanding();
  const seg = useRef(null);

  // radio pattern for the playlist: arrows move the choice, Tab enters on the checked one
  const segKeys = e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (s.pl + d + PLAYLISTS.length) % PLAYLISTS.length;
    actions.setPlaylist(n);
    seg.current.querySelectorAll('button')[n].focus();
  };
  const submit = e => {
    e.preventDefault();
    openCheckout({ order: quote.order, label: `Boost ${quote.route.replace(/^Da /, 'da ')}, ${quote.pl}`, price: quote.price });
  };
  const from = s.from, to = s.to;

  return (
    <form className="panel" id="calc" noValidate onSubmit={submit}>
      <h2 className="h2">Calcola il tuo boost</h2>

      <div className="field">
        <RankField id="rFrom" label="Rango attuale" value={from} onChange={actions.setFrom} lessLabel="Abbassa il rango attuale" moreLabel="Alza il rango attuale" />
      </div>
      <div className="field">
        <RankField id="rTo" label="Rango obiettivo" value={to} onChange={actions.setTo} lessLabel="Abbassa il rango obiettivo" moreLabel="Alza il rango obiettivo" />
        <div className="goals" role="group" aria-label="Obiettivi rapidi">
          {GOALS.map(([g, text]) => <button key={g} type="button" className={s.goal === g ? 'on' : undefined} onClick={() => actions.goal(g)}>{text}</button>)}
        </div>
        <div className="ladder" id="ladder" aria-hidden="true">
          {RANKS.map((r, i) => (
            <i key={i} style={{ '--c1': r.c1, '--c2': r.c2 }} data-t={i % 3 === 0 ? TIER_LETTERS[r.tier] : undefined}
              className={[i > from && i <= to && 'in', i === from && 'from', i === to && 'to'].filter(Boolean).join(' ') || undefined} />
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label" id="plLabel">Playlist</span>
        <div className="seg" role="radiogroup" aria-labelledby="plLabel" id="playlist" ref={seg} onKeyDown={segKeys}>
          <i style={{ transform: `translateX(${s.pl * 100}%)` }} />
          {PLAYLISTS.map((p, i) => (
            <button key={p} type="button" role="radio" aria-checked={i === s.pl} tabIndex={i === s.pl ? 0 : -1} onClick={() => actions.setPlaylist(i)}>{p}</button>
          ))}
        </div>
      </div>

      <div className="field opts">
        {OPTIONS.map(([key, title, hint]) => (
          <label className="opt" key={key}>
            <span>{title}<small>{hint}</small></span>
            <input type="checkbox" id={key === 'prio' ? 'prio' : undefined} checked={s[key]} onChange={() => actions.toggle(key)} />
            <i className="switch" />
          </label>
        ))}
      </div>

      <div className="total">
        <div>
          <p className="route" id="route">{`${quote.route} in ${quote.pl}`}</p>
          <div className="amount-row"><Amount value={quote.final} /><s className="was" id="was">{quote.bundle ? money(quote.full) : ''}</s></div>
          <div className="eta" id="eta">{quote.eta}</div>
        </div>
        <button className="btn btn-blue btn-lg" type="submit">Ordina il boost</button>
      </div>
      <p className={`save${!quote.bundle && quote.save ? ' nudge' : ''}`} id="save" aria-live="polite">{quote.save}</p>
      <p className="assure">Paghi solo quando un booster accetta. Quello che non viene consegnato ti viene rimborsato.</p>
    </form>
  );
}

export { BUNDLE };
