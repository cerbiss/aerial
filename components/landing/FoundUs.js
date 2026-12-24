'use client';
import { useEffect, useRef, useState } from 'react';
import { NAMED, SOURCES } from '../../lib/sources.js';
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

// "How did you find us?", needed for every order. A visitor who came from a streamer's link has already answered.
// Whoever names a streamer gets the same discount as from the link, as soon as the name is recognised.
//   deal      the discount to show right now, from the link or from the name
//   answer()  { from } to send with the order, or { miss: [ref, message] } when something is missing. It waits for a
//             name still being checked, and stops once on a name we do not know, so nobody pays full price by surprise.
export function useFoundUs(linkDeal) {
  const { t } = useLang();
  const [other, setOther] = useState(false);        // "it was not that streamer"
  const [how, setHow] = useState('');
  const [who, setWho] = useState('');
  const [found, setFound] = useState(null);         // the last answer from the server, and for which name
  const howRef = useRef(null), whoRef = useRef(null), latest = useRef('');
  const viaLink = Boolean(linkDeal) && !other;
  const q = !viaLink && NAMED.includes(how) ? bare(who) : '';
  const known = found && found.q === q ? found : null;
  latest.current = q;

  useEffect(() => {
    if (q.length < 2 || known) return undefined;
    const id = setTimeout(() => lookUp(q).then(f => { if (latest.current === f.q) setFound(f); }), 450);
    return () => clearTimeout(id);
  }, [q, known]);

  const deal = viaLink ? linkDeal : known && gives(known.deal) ? known.deal : null;
  async function answer() {
    if (viaLink) return { from: { how: 'link' } };
    if (!how) return { miss: [howRef, t('Dicci come ci hai trovato.')] };
    if (how === 'streamer' && q.length < 2) return { miss: [whoRef, t('Scrivi il nome dello streamer.')] };
    if (q.length >= 2 && !known) {
      const f = await lookUp(q);
      setFound(f);
      if (!f.error && !gives(f.deal) && !(f.deal && f.deal.used)) return { miss: [whoRef, t('Leggi qui sopra: senza un nome che conosciamo non c’è sconto. Se va bene così, premi di nuovo.')] };
    }
    return { from: { how, name: q } };
  }
  return { linkDeal, viaLink, setOther, how, setHow, who, setWho, q, known, deal, howRef, whoRef, answer };
}

export default function FoundUs({ f }) {
  const { t } = useLang();
  if (f.viaLink) {
    return (
      <div className="co-from">
        <p>{t('Ti manda')} <b>{f.linkDeal.name}</b>: {t('sconto del {pct}% già tolto.', f.linkDeal)}</p>
        <button type="button" onClick={() => { f.setOther(true); setTimeout(() => f.howRef.current && f.howRef.current.focus(), 30); }}>{t('Cambia')}</button>
      </div>
    );
  }
  const { known, q } = f;
  const note = q.length < 2 ? null
    : !known ? ['', t('Cerco…')]
    : known.error ? ['', t.error(known.error)]
    : !known.deal ? ['no', t('Non conosciamo questo nome: controlla come si scrive. Se vai avanti, l’ordine parte senza sconto.')]
    : known.deal.own ? ['no', t('Sei tu: lo sconto non vale sui tuoi ordini.')]
    : known.deal.used ? ['', t('Grazie! Lo sconto di {name} vale solo sul primo ordine.', known.deal)]
    : ['yes', t('Trovato: {name}, sconto del {pct}% applicato.', known.deal)];
  return (
    <>
      <label className="co-f">{t('Come ci hai trovato?')}
        <select name="found" id="coHow" ref={f.howRef} value={f.how} required onChange={e => { if (e.target.value === 'link') f.setOther(false); else f.setHow(e.target.value); }}>
          <option value="" disabled>{t('Scegli una risposta')}</option>
          {f.linkDeal ? <option value="link">{t('Dal link di {name}', f.linkDeal)}</option> : null}
          {SOURCES.map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select>
      </label>
      {NAMED.includes(f.how) ? (
        <label className="co-f">{f.how === 'streamer' ? t('Nome dello streamer') : t('Di chi era il video? (se lo ricordi)')}
          <input type="text" name="who" id="coWho2" ref={f.whoRef} value={f.who} onChange={e => f.setWho(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck="false" enterKeyHint="next" aria-describedby="coWhoNote" />
          <small id="coWhoNote" role="status" className={note ? note[0] : undefined}>{note ? note[1] : t('Se non lo ricordi scrivi quello che sai: lo controlliamo noi.')}</small>
        </label>
      ) : null}
    </>
  );
}
