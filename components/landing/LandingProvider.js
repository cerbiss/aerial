'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import PR from '../../lib/pricing.js';
import { msg, rankName } from '../../lib/i18n.js';
import { getSession } from '../../lib/session.js';
import { useLang } from '../LangProvider.js';

// The state the home page shares: the calculator's choices, the quote they produce (the calculator, the
// floating dock and the closing card all show it) and the order the checkout dialog is confirming.
// Prices come from lib/pricing.js, the same module the payment API re-prices with.
const { RANKS, BUNDLE } = PR;
export const PLAYLISTS = Object.keys(PR.PLAYLISTS);          // ['1v1', '2v2', '3v3']
export const EXTRA_KEYS = ['duo', 'prio', 'stream'];

const MAX = RANKS.length - 1;
const START = { from: 10, to: 14, pl: 1, duo: false, prio: false, stream: false, goal: null };

// `l` is what useLang() returns: the texts and the number format of the page's language. `deal` is the discount of the
// streamer link the visitor came from ({ name, pct }), or null.
export function quoteOf(s, l, deal = null) {
  const { t } = l;
  const money = v => l.euro(v, v >= 100);              // cents under 100 €, whole euros from there up
  const a = s.from, b = s.to, pl = PLAYLISTS[s.pl];
  const extras = EXTRA_KEYS.filter(k => s[k]);
  const { full, cents: list, levels, bundle, hours } = PR.boost({ from: a, to: b, playlist: pl, extras });
  const cents = deal ? PR.off(list, deal.pct) : list, final = cents / 100;
  const ends = { a: rankName(t, RANKS[a].label), b: rankName(t, RANKS[b].label) };
  const route = RANKS[b].label[0] === 'A' ? t('Da {a} ad {b}', ends) : t('Da {a} a {b}', ends);   // "ad Argento", "a Platino I"
  // boosters play about 10 hours a day; priority finishes ~25% sooner
  const h = hours * (s.prio ? 0.75 : 1);
  const when = h <= 12 ? t('{a}–{b} ore', { a: Math.max(2, Math.round(h)), b: Math.round(h * 1.5) + 2 })
    : t('{a}–{b} giorni', { a: Math.ceil(h / 10), b: Math.ceil(h / 10) + 1 });
  return {
    route, pl, final, full, bundle, levels, price: money(final),
    eta: levels > 1 ? t('{n} livelli, circa {when}', { n: levels, when }) : t('1 livello, circa {when}', { when }),
    label: `Boost ${route[0].toLowerCase()}${route.slice(1)}, ${pl}`,
    was: bundle || deal ? money(full) : '',
    nudge: !bundle && levels === BUNDLE.from - 1,
    save: bundle && deal ? t('Risparmi {price}: {off}% perché sono almeno {n} livelli, più il {pct}% di {name}.', { price: money(full - final), n: BUNDLE.from, off: BUNDLE.off * 100, ...deal })
      : bundle ? t('Risparmi {price}. Gli ordini da {n} livelli in su hanno il {off}% di sconto.', { price: money(full - final), n: BUNDLE.from, off: BUNDLE.off * 100 })
      : levels === BUNDLE.from - 1 ? t('Aggiungi un livello e tutto l’ordine ha il {off}% di sconto.', { off: BUNDLE.off * 100 })
      : deal ? t('Risparmi {price} con il {pct}% di {name}.', { price: money(full - final), ...deal }) : '',
    checkout: { list, money: c => money(c / 100), order: { kind: 'boost', from: a, to: b, playlist: pl, extras } },
  };
}

// A coaching plan: whole euros, as on the cards, unless the discount leaves some cents.
export function planOf(plan, l, deal = null) {
  const list = PR.toCents(PR.COACHING[plan].eur), cents = deal ? PR.off(list, deal.pct) : list;
  const money = c => l.euro(c / 100, c % 100 === 0);
  return { cents, money, price: money(cents), was: deal ? money(list) : '', checkout: { list, money, order: { kind: 'coaching', plan } } };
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
  const l = useLang();
  const [s, setS] = useState(START);
  const [pending, setPending] = useState(null);            // the order the checkout dialog is open for
  const [link, setLink] = useState(null);                  // the streamer link the visitor came from
  const deal = link && !link.own && !link.used ? link : null;   // …and its discount: none on one's own link, or after the first order
  const quote = useMemo(() => quoteOf(s, l, deal), [s, l, deal]);
  useEffect(() => { let live = true; getSession().then(a => { if (live) setLink(a.deal); }); return () => { live = false; }; }, []);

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
    s, quote, actions, pending, link, deal,
    linkAnswered: () => setLink(d => d && { ...d, ask: false }),   // see LinkNotice
    openCheckout: p => setPending(p),
    closeCheckout: () => setPending(null),
    // what the dialog needs: the order, its price before any discount, and how to write a price
    orderQuote: () => setPending({ ...quote.checkout, label: quote.label }),
  }), [s, quote, actions, pending, link, deal]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const clampRank = v => Math.max(0, Math.min(MAX, Math.round(+v)));
export { RANKS, BUNDLE, MAX as MAX_RANK };
export const COACHING = PR.COACHING;
export const TIER_LETTERS = [msg('B'), msg('A'), msg('O'), msg('P'), msg('D'), msg('C'), msg('GC'), msg('SSL')];   // under the ladder
