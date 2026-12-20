'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import PR from '../../lib/pricing.js';

// The state the home page shares: the calculator's choices, the quote they produce (the calculator, the
// floating dock and the closing card all show it) and the order the checkout dialog is confirming.
// Prices come from lib/pricing.js, the same module the payment API re-prices with.
const { RANKS, BUNDLE } = PR;
export const PLAYLISTS = Object.keys(PR.PLAYLISTS);          // ['1v1', '2v2', '3v3']
export const EXTRA_KEYS = ['duo', 'prio', 'stream'];

const eur2 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money = v => (v < 100 ? eur2 : eur0).format(v);
export const money0 = v => eur0.format(v);

const toRank = i => (RANKS[i].label[0] === 'A' ? 'ad ' : 'a ') + RANKS[i].label;   // "ad Argento", "a Platino I"
const MAX = RANKS.length - 1;
const START = { from: 10, to: 14, pl: 1, duo: false, prio: false, stream: false, goal: null };

export function quoteOf(s) {
  const a = s.from, b = s.to, pl = PLAYLISTS[s.pl];
  const extras = EXTRA_KEYS.filter(k => s[k]);
  const { full, cents, levels, bundle, hours } = PR.boost({ from: a, to: b, playlist: pl, extras });
  const final = cents / 100;
  const route = `Da ${RANKS[a].label} ${toRank(b)}`;
  // boosters play about 10 hours a day; priority finishes ~25% sooner
  const h = hours * (s.prio ? 0.75 : 1);
  const when = h <= 12 ? `${Math.max(2, Math.round(h))}–${Math.round(h * 1.5) + 2} ore` : `${Math.ceil(h / 10)}–${Math.ceil(h / 10) + 1} giorni`;
  return {
    route, pl, final, full, bundle, levels, price: money(final),
    eta: `${levels} livell${levels > 1 ? 'i' : 'o'}, circa ${when}`,
    save: bundle ? `Risparmi ${money(full - final)}. Gli ordini da ${BUNDLE.from} livelli in su hanno il ${BUNDLE.off * 100}% di sconto.`
      : levels === BUNDLE.from - 1 ? `Aggiungi un livello e tutto l’ordine ha il ${BUNDLE.off * 100}% di sconto.` : '',
    order: { kind: 'boost', from: a, to: b, playlist: pl, extras },
  };
}

// keeps "to" above "from": the end the visitor is not moving gives way
function fix(s, moved) {
  let a = s.from, b = s.to;
  if (b <= a) {
    if (moved === 'to') { a = Math.max(0, b - 1); b = a + 1; } else { b = Math.min(MAX, a + 1); a = b - 1; }
  }
  return { ...s, from: a, to: b };
}

const Ctx = createContext(null);
export const useLanding = () => useContext(Ctx);

export default function LandingProvider({ children }) {
  const [s, setS] = useState(START);
  const [pending, setPending] = useState(null);            // the order the checkout dialog is open for
  const quote = useMemo(() => quoteOf(s), [s]);

  // the scene listens for 'calc' to give the car a little rev when the visitor changes the price
  const change = useCallback((fn, moved) => { setS(p => fix(fn(p), moved)); dispatchEvent(new CustomEvent('calc')); }, []);
  const actions = useMemo(() => ({
    setFrom: v => change(p => ({ ...p, from: clampRank(v) }), 'from'),
    setTo: v => change(p => ({ ...p, to: clampRank(v), goal: null }), 'to'),
    setPlaylist: i => change(p => ({ ...p, pl: i })),
    toggle: key => change(p => ({ ...p, [key]: !p[key] })),
    goal: g => change(p => ({ ...p, to: clampRank(g === 'next' ? p.from + 1 : Math.max(p.from + 1, g)), goal: g }), 'to'),
    preset: duo => change(p => ({ ...p, duo })),
  }), [change]);

  // restore the last quote (picks up where the visitor left off), then keep it saved
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      const q = JSON.parse(localStorage.getItem('aerial-quote') || 'null');
      if (q && q.b > q.a && q.a >= 0 && q.b <= MAX) setS(p => ({ ...p, from: q.a, to: q.b, pl: PLAYLISTS[q.pl] ? q.pl : p.pl, ...Object.fromEntries(EXTRA_KEYS.map((k, i) => [k, !!(q.x || [])[i]])) }));
    } catch (e) { /* no saved quote */ }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem('aerial-quote', JSON.stringify({ a: s.from, b: s.to, pl: s.pl, x: EXTRA_KEYS.map(k => s[k]) })); } catch (e) { /* private mode */ }
  }, [s, hydrated]);

  const value = useMemo(() => ({
    s, quote, actions, pending,
    openCheckout: p => setPending(p),
    closeCheckout: () => setPending(null),
    orderQuote: () => setPending({ order: quote.order, label: `Boost ${quote.route.replace(/^Da /, 'da ')}, ${quote.pl}`, price: quote.price }),
  }), [s, quote, actions, pending]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const clampRank = v => Math.max(0, Math.min(MAX, Math.round(+v)));
export { RANKS, BUNDLE, MAX as MAX_RANK };
export const COACHING = PR.COACHING;
export const TIER_LETTERS = ['B', 'A', 'O', 'P', 'D', 'C', 'GC', 'SSL'];
