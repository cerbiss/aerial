'use client';
import { toast } from '@/components/Toaster.js';
import { useLang } from '@/components/LangProvider.js';
import { msg, orderTitle } from '@/lib/i18n.js';

// The three sums of a streamer link: on the way, to be paid, paid. The same on the streamer's page and in the admin panel.
export function LinkSums({ p, labels }) {
  const { t, money } = useLang();
  return (
    <>
      <dl className="sums">
        {[['coming_cents', labels[0]], ['due_cents', labels[1]], ['paid_cents', labels[2]]].map(([key, label]) => <div key={key}><dt>{t(label)}</dt><dd>{money(p[key])}</dd></div>)}
      </dl>
      {p.due_cents < 0 ? <p className="small muted">{t('Sotto zero: un ordine già pagato è stato rimborsato. Si scala dai prossimi guadagni.')}</p> : null}
    </>
  );
}

export function useCopyLink() {
  const { t, href } = useLang();
  const address = slug => location.origin + href(`/r/${slug}`);
  const copy = async slug => {
    try { await navigator.clipboard.writeText(address(slug)); toast(t('Link copiato.')); }
    catch (e) { toast(t('Non riesco a copiarlo: selezionalo e copialo a mano.'), true); }
  };
  return { address, copy };
}

const STATE = { coming: msg('In arrivo'), completed: msg('Guadagnato'), refunded: msg('Rimborsato') };

// The streamer's side of a link: the address to share and what it earned. Nothing here says who the customers are.
export default function MyLink({ p }) {
  const { t, money, when } = useLang();
  const { address, copy } = useCopyLink();
  return (
    <section className="card">
      <h2>{t('Il tuo link')}</h2>
      {p.active ? <p className="muted small">{t('Chi lo apre ha il {pct}% di sconto sul primo ordine, entro 30 giorni se accetta di farselo ricordare. Tu guadagni il {share}% di quell’ordine, tolta la commissione del pagamento.', { pct: p.discount_pct, share: p.share_pct })}</p>
        : <div className="msg info">{t('Il link è spento: chi lo apre non ha più lo sconto. Quello che hai guadagnato resta tuo.')}</div>}
      <div className="linkbox"><span>{address(p.slug)}</span><button type="button" className="btn btn-sm btn-blue" onClick={() => copy(p.slug)}>{t('Copia')}</button></div>
      {p.active ? <p className="small linkhint">{t('Chi non apre il link può scrivere “{name}” quando ordina: vale lo stesso. Dillo in live.', p)}</p> : null}
      <LinkSums p={p} labels={[msg('In arrivo'), msg('Da ricevere'), msg('Già ricevuti')]} />
      <p className="small muted">{t('“In arrivo” sono gli ordini pagati e non ancora finiti. Quando condividi il link scrivi che è pubblicità, per esempio con #adv.')}</p>
      {p.team.length ? <p className="small">{t('Guadagni anche dagli ordini di chi hai portato:')} {p.team.map(x => `${x.name} (${x.pct}%)`).join(', ')}.</p> : null}
      {p.recent.length ? (
        <>
          <h3>{t('Ultimi ordini')}</h3>
          <ul className="ledger">
            {p.recent.map(o => (
              <li key={o.number}>
                <span>{orderTitle(t, o.title)}<small>{when(o.created_at)}{o.via ? ` · ${t('dal link di {name}', { name: o.via })}` : ''}</small></span>
                <span><b>{money(o.cents)}</b><small>{t(STATE[o.state])}</small></span>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="small muted">{t('Ancora nessun ordine dal tuo link.')}</p>}
      {p.payouts.length ? (
        <>
          <h3>{t('Pagamenti ricevuti')}</h3>
          <ul className="ledger">{p.payouts.map(x => <li key={x.id}><span>{when(x.created_at)}</span><b>{money(x.cents)}</b></li>)}</ul>
        </>
      ) : null}
    </section>
  );
}
