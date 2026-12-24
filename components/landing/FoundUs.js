'use client';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../LangProvider.js';

const bare = text => text.trim().replace(/\s+/g, ' ');
const gives = d => Boolean(d) && !d.own && !d.used;      // a streamer we know, and this customer gets their discount

// Asks the server whether a streamer goes by this name: { q, deal } or { q, error }.
async function lookUp(q) {
  try {
    const r = await fetch(`/api/streamer?name=${encodeURIComponent(q)}`, { credentials: 'same-origin' }), d = await r.json();
    return r.ok ? { q, deal: d.deal } : { q, error: d.error };
  } catch (e) { return { q, error: 'Connessione assente. Riprova.' }; }
}

// Which streamer sent the customer. Whoever came from a link has nothing to say: it is that streamer. The others may
// type a name, and get the same discount as from the link as soon as we recognise it. After the first order (`again`)
// there is no discount, so nothing is asked.
//   deal      the discount to show right now, from the link or from the name
//   answer()  { from } to send with the order, or { miss: [ref, message] }. It waits for a name still being checked,
//             and stops once on a name we do not know, so nobody pays full price by surprise.
export function useFoundUs(linkDeal, again) {
  const { t } = useLang();
  const [who, setWho] = useState('');
  const [found, setFound] = useState(null);         // the last answer from the server, and for which name
  const whoRef = useRef(null), latest = useRef('');
  const asks = !linkDeal && !again, q = asks ? bare(who) : '';
  const known = found && found.q === q ? found : null;
  latest.current = q;

  useEffect(() => {
    if (q.length < 2 || known) return undefined;
    const id = setTimeout(() => lookUp(q).then(f => { if (latest.current === f.q) setFound(f); }), 450);
    return () => clearTimeout(id);
  }, [q, known]);

  const deal = linkDeal || (known && gives(known.deal) ? known.deal : null);
  async function answer() {
    if (linkDeal) return { from: { how: 'link' } };
    if (q.length >= 2 && !known) {
      const f = await lookUp(q);
      setFound(f);
      if (!f.error && !gives(f.deal) && !(f.deal && f.deal.used)) return { miss: [whoRef, t('Leggi qui sopra: senza un nome che conosciamo non c’è sconto. Se va bene così, premi di nuovo.')] };
    }
    return { from: { name: q } };
  }
  return { linkDeal, asks, who, setWho, q, known, deal, whoRef, answer };
}

export default function FoundUs({ f }) {
  const { t } = useLang();
  if (f.linkDeal) return <p className="co-from">{t('Ti manda')} <b>{f.linkDeal.name}</b>: {t('sconto del {pct}% già tolto.', f.linkDeal)}</p>;
  if (!f.asks) return null;
  const { known, q } = f;
  const note = q.length < 2 ? null
    : !known ? ['', t('Cerco…')]
    : known.error ? ['', t.error(known.error)]
    : !known.deal ? ['no', t('Non conosciamo questo nome: controlla come si scrive. Se vai avanti, l’ordine parte senza sconto.')]
    : known.deal.own ? ['no', t('Sei tu: lo sconto non vale sui tuoi ordini.')]
    : known.deal.used ? ['', t('Grazie! Lo sconto di {name} vale solo sul primo ordine.', known.deal)]
    : ['yes', t('Trovato: {name}, sconto del {pct}% applicato.', known.deal)];
  // the hint does not promise a discount: it would have people type names of streamers they have never watched
  return (
    <label className="co-f">{t('Ti ha mandato uno streamer? (facoltativo)')}
      <input type="text" name="who" id="coWho2" ref={f.whoRef} value={f.who} onChange={e => f.setWho(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck="false" enterKeyHint="next" aria-describedby="coWhoNote" />
      <small id="coWhoNote" role="status" className={note ? note[0] : undefined}>{note ? note[1] : t('Scrivi il suo nome, così lo ringraziamo.')}</small>
    </label>
  );
}
