'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { msg, rankName } from '../../lib/i18n.js';
import { useLang } from '../LangProvider.js';
import { MAX_RANK, PLAYLISTS, RANKS, TIER_LETTERS, useLanding } from './LandingProvider.js';

const GOALS = [['next', msg('Rango successivo')], [12, msg('Diamante')], [15, msg('Campione')], [18, msg('Gran Campione')], [21, msg('SSL')]];
const OPTIONS = [
  ['duo', msg('Gioca con il booster'), msg('Duo sul tuo account. +35%')],
  ['prio', msg('Priorità'), msg('Parte per primo, finisce circa il 25% prima. +20%')],
  ['stream', msg('Diretta'), msg('Guarda ogni partita in tempo reale. +10%')],
];

// The amount counts up to the new price instead of jumping. The text node is written once by React and
// then only touched here, so a re-render never flashes the final value first.
function Amount({ value }) {
  const { euro } = useLang();
  const money = useCallback(v => euro(v, v >= 100), [euro]);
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
  }, [value, money]);
  return (
    <>
      <span className="amount" id="amount" ref={ref} aria-hidden="true">{first}</span>
      <span className="sr-only" aria-live="polite">{money(value)}</span>
    </>
  );
}

function RankField({ id, label, value, min = 0, max = MAX_RANK, onChange, lessLabel, moreLabel }) {
  const { t } = useLang();
  const r = RANKS[value], name = rankName(t, r.label);
  return (
    <>
      <div className="field-top"><label htmlFor={id}>{label}</label><span className="rank"><i className="gem" style={{ '--c1': r.c1, '--c2': r.c2 }} /><span>{name}</span></span></div>
      <div className="slider-row">
        <button type="button" className="step" aria-label={lessLabel} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <div className="slider">
          <input id={id} type="range" min="0" max={MAX_RANK} value={value} aria-valuetext={name} style={{ '--pct': `${(value / MAX_RANK) * 100}%` }} onChange={e => onChange(+e.target.value)} />
        </div>
        <button type="button" className="step" aria-label={moreLabel} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </>
  );
}

export default function Calculator() {
  const { s, quote, actions, openCheckout } = useLanding();
  const { t } = useLang();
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
    openCheckout({ order: quote.order, label: quote.label, price: quote.price });
  };
  const from = s.from, to = s.to;

  return (
    <form className="panel" id="calc" noValidate onSubmit={submit}>
      <h2 className="h2">{t('Calcola il tuo boost')}</h2>

      <div className="field">
        <RankField id="rFrom" label={t('Rango attuale')} value={from} max={MAX_RANK - 1} onChange={actions.setFrom} lessLabel={t('Abbassa il rango attuale')} moreLabel={t('Alza il rango attuale')} />
      </div>
      <div className="field">
        <RankField id="rTo" label={t('Rango obiettivo')} value={to} min={1} onChange={actions.setTo} lessLabel={t('Abbassa il rango obiettivo')} moreLabel={t('Alza il rango obiettivo')} />
        <div className="goals" role="group" aria-label={t('Obiettivi rapidi')}>
          {GOALS.map(([g, text]) => <button key={g} type="button" className={s.goal === g ? 'on' : undefined} aria-pressed={s.goal === g} onClick={() => actions.goal(g)}>{t(text)}</button>)}
        </div>
        <div className="ladder" id="ladder" aria-hidden="true">
          {RANKS.map((r, i) => (
            <i key={i} style={{ '--c1': r.c1, '--c2': r.c2 }} data-t={i % 3 === 0 ? t(TIER_LETTERS[r.tier]) : undefined}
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
            <span>{t(title)}<small>{t(hint)}</small></span>
            <input type="checkbox" id={key === 'prio' ? 'prio' : undefined} checked={s[key]} onChange={() => actions.toggle(key)} />
            <i className="switch" />
          </label>
        ))}
      </div>

      <div className="total">
        <div>
          <p className="route" id="route">{t('{route} in {pl}', quote)}</p>
          <div className="amount-row"><Amount value={quote.final} /><s className="was" id="was">{quote.was}</s></div>
          <div className="eta" id="eta">{quote.eta}</div>
        </div>
        <button className="btn btn-blue btn-lg" type="submit">{t('Ordina il boost')}</button>
      </div>
      <p className={`save${!quote.bundle && quote.save ? ' nudge' : ''}`} id="save" aria-live="polite">{quote.save}</p>
      <p className="assure">{t('Se non troviamo un booster ti rimborsiamo tutto. Se ci fermiamo prima dell’obiettivo, i livelli che mancano.')}</p>
    </form>
  );
}
