import Image from 'next/image';
import './landing.css';
import P from '@/lib/pricing.js';
import { QA } from '@/lib/faq.js';
import { euro, hrefIn } from '@/lib/i18n.js';
import { alternates, getT } from '@/lib/messages.js';
import Mark, { Wordmark } from '@/components/Mark.js';
import { LangSwitch } from '@/components/Tools.js';
import LandingProvider from '@/components/landing/LandingProvider.js';
import Header from '@/components/landing/Header.js';
import Swatches from '@/components/landing/Swatches.js';
import Steps from '@/components/landing/Steps.js';
import Calculator from '@/components/landing/Calculator.js';
import Faq from '@/components/landing/Faq.js';
import Dock from '@/components/landing/Dock.js';
import Checkout from '@/components/landing/Checkout.js';
import Smooth from '@/components/landing/Smooth.js';
import SceneLoader from '@/components/landing/SceneLoader.js';
import Tilt from '@/components/landing/Tilt.js';
import { Words } from '@/components/landing/Words.js';
import { ViewHeadline } from '@/components/landing/Split.js';
import { PresetButton, PlanButton, QuoteCard } from '@/components/landing/Buttons.js';

export async function generateMetadata({ params }) {
  const { lang } = await params;
  return { alternates: alternates(lang, '/') };
}

// The home page. Everything that is plain content is rendered on the server and arrives as HTML; the
// calculator, checkout, header, FAQ, steps and the 3D car are small client components that take over after.
export default async function Home({ params }) {
  const { lang } = await params;
  const t = getT(lang), href = hrefIn(lang);
  const h1 = t('Sali di rango, senza grindare');

  // Prices on the cards come from the price list, like everything that is charged.
  const { single, five, season } = P.COACHING;
  const level = P.TIERS[0][3], duo = level * (1 + P.EXTRAS.duo.x);
  const whole = v => euro(lang, v, true);

  // Lets search engines show the questions under the result. "<" is escaped so no text can close the tag.
  const faq = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang,
    mainEntity: QA.map(([q, a]) => ({ '@type': 'Question', name: t(q), acceptedAnswer: { '@type': 'Answer', text: t(a) } })),
  }).replace(/</g, '\\u003c');

  return (
    <LandingProvider>
      <SceneLoader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faq }} />
      <a className="skip" href="#main">{t('Vai al contenuto')}</a>
      <Header />

      <main id="main" tabIndex={-1}>
        {/* HERO */}
        <section id="hero" data-anchors="hero">
          <div className="drag-zone" id="drag" aria-hidden="true" />
          <div className="wrap hero-top">
            <h1 className="split auto" id="h1" aria-label={h1}><Words text={h1} /></h1>
          </div>
          <Image className="car-still" src="/car.webp" width={954} height={631} alt="" preload sizes="(max-width: 960px) 88vw, 700px" />
          <div className="wrap hero-bottom">
            <div className="hero-copy fade-in">
              <p className="lead">{t('Giocatori Gran Campione e SSL salgono per te, giocano con te o ti allenano. Da Bronzo a SSL, dall’1v1 al 3v3, su PC e console.')}</p>
              <div className="ctas">
                <a className="btn btn-blue" href="#price">{t('Calcola il boost')}</a>
                <a className="btn btn-line" href="#services">{t('Vedi i servizi')}</a>
              </div>
              <p className="micro">{t('Da {price} a livello. Quello che non consegniamo te lo rimborsiamo.', { price: whole(level) })}</p>
              {lang === 'it' && <p className="micro foreign"><LangSwitch className="foreign-link">View this page in English</LangSwitch></p>}
            </div>
            <Swatches />
          </div>
        </section>

        {/* PROOF */}
        <section id="proof" data-anchors="proof" aria-label={t('Perché Aerial')}>
          <div className="wrap block">
            <div className="facts">
              <div className="fact"><h3>{t('Solo booster GC e SSL')}</h3><p>{t('Ogni booster è verificato Gran Campione o superiore.')}</p></div>
              <div className="fact"><h3>{t('Pausa quando vuoi')}</h3><p>{t('Vuoi giocare stasera? Scrivilo in chat, il booster riprende dopo.')}</p></div>
              <div className="fact"><h3>{t('Rimborso per livello')}</h3><p>{t('Quello che non consegniamo ti viene rimborsato.')}</p></div>
              <div className="fact"><h3>{t('Offline, nella tua regione')}</h3><p>{t('“Appari offline” resta attivo e il booster gioca dalla tua regione.')}</p></div>
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section id="services" data-anchors="services">
          <div className="wrap two">
            <div className="right block">
              <h2 className="h2">{t('Scegli come salire')}</h2>
              <p className="lead under">{t('Passa il controller, oppure tienilo e gioca in coda con un pro.')}</p>
              <div className="svc-main">
                <Tilt className="svc-card">
                  <h3>{t('Boost di rango')}</h3>
                  <p className="svc-price"><small>{t('da')}</small> {whole(level)} <small>{t('a livello')}</small></p>
                  <p className="svc-desc">{t('Un booster gioca sul tuo account, offline, fino al rango che hai scelto.')}</p>
                  <PresetButton duo={false}>{t('Calcola un boost di rango')}</PresetButton>
                </Tilt>
                <Tilt className="svc-card">
                  <h3>{t('Coda in duo')}</h3>
                  <p className="svc-price"><small>{t('da')}</small> {euro(lang, duo)} <small>{t('a livello')}</small></p>
                  <p className="svc-desc">{t('Tieni il tuo account e gioca ogni partita insieme a un Gran Campione.')}</p>
                  <PresetButton duo>{t('Calcola un boost in duo')}</PresetButton>
                </Tilt>
              </div>
              <p className="svc-more">{t('Disponibili anche')}</p>
              <ul className="svc">
                <li><h3>{t('Boost di vittorie')}</h3><p>{t('Vittorie per le ricompense stagionali e le sfide.')}</p><span className="price">{t('da')} {whole(1)}<small>{t('a vittoria')}</small></span></li>
                <li><h3>{t('Partite di piazzamento')}</h3><p>{t('Inizia la stagione al rango che ti spetta.')}</p><span className="price">{t('da')} {whole(19)}<small>{t('tutte e 10 le partite')}</small></span></li>
                <li><h3>{t('Carry nei tornei')}</h3><p>{t('Un compagno pro per i tornei in calendario.')}</p><span className="price">{t('da')} {whole(9)}<small>{t('a vittoria')}</small></span></li>
              </ul>
            </div>
          </div>
        </section>

        {/* PROCESS (pinned while the car drives across) */}
        <section id="process" data-anchors="process-a,process-b">
          <div className="sticky">
            <div className="wrap">
              <div className="proc-head">
                <h2 className="h2">{t('Come funziona un ordine')}</h2>
                <p className="lead">{t('Niente trattative su Discord: scegli, paghi e segui tutto dal tuo account, chat compresa.')}</p>
              </div>
              <Steps />
            </div>
          </div>
        </section>

        {/* CALCULATOR */}
        <section id="price" data-anchors="price">
          <div className="wrap two">
            <div className="right block">
              <Calculator />
            </div>
          </div>
        </section>

        {/* COACHING */}
        <section id="coaching" data-anchors="coaching">
          <div className="wrap block">
            <h2 className="h2">{t('Oppure migliora tu')}</h2>
            <p className="lead under">{t('Gli stessi giocatori ti allenano dal vivo. Analisi dei replay e un piano che puoi continuare a usare.')}</p>
            <div className="plans">
              <article className="plan">
                <h3>{t('Sessione singola')}</h3>
                <div className="cost">{whole(single.eur)} <small>{t('un’ora')}</small></div>
                <ul><li>{t('Un’ora dal vivo, in chiamata vocale')}</li><li>{t('Un replay analizzato')}</li><li>{t('Esercizi per la settimana')}</li></ul>
                <PlanButton plan="single" className="btn-line">{t('Prenota una sessione')}</PlanButton>
              </article>
              <article className="plan pick">
                <h3>{t('Cinque sessioni')}</h3>
                <div className="cost">{whole(five.eur)} <small>{t('{price} a sessione', { price: whole(five.eur / 5) })}</small></div>
                <p className="save-tag">{t('Risparmi {price} rispetto a cinque sessioni singole', { price: whole(single.eur * 5 - five.eur) })}</p>
                <ul><li>{t('Cinque sessioni dal vivo')}</li><li>{t('Analisi dei replay illimitate')}</li><li>{t('Un piano di allenamento settimanale')}</li><li>{t('Chat con il coach tra una sessione e l’altra')}</li></ul>
                <PlanButton plan="five" className="btn-blue">{t('Prenota cinque sessioni')}</PlanButton>
              </article>
              <article className="plan">
                <h3>{t('Stagione')}</h3>
                <div className="cost">{whole(season.eur)} <small>{t('al mese')}</small></div>
                <p className="save-tag muted-tag">{t('Circa {price} a settimana', { price: whole(season.eur * 12 / 52) })}</p>
                <ul><li>{t('Una sessione ogni settimana')}</li><li>{t('Dieci partite in duo al mese')}</li><li>{t('Preparazione ai tornei')}</li><li>{t('Prima scelta sugli orari')}</li></ul>
                <PlanButton plan="season" className="btn-line">{t('Inizia una stagione')}</PlanButton>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" data-anchors="faq">
          <div className="wrap two">
            <div className="left block">
              <h2 className="h2">{t('Domande')}</h2>
              <Faq />
            </div>
          </div>
        </section>

        {/* CTA */}
        <section id="cta" data-anchors="cta">
          <div className="wrap">
            <ViewHeadline id="ctaTitle" text={t('La prossima stagione, più in alto')} />
          </div>
          <div className="wrap cta-bottom">
            <QuoteCard />
            <footer>
              <a className="brand" href="#hero" aria-label={t('Aerial, torna su')}><Mark id="mk-foot" /><Wordmark /></a>
              <p>
                {t('Aerial non è affiliato, approvato o sponsorizzato da Psyonix LLC o Epic Games. Rocket League e Octane sono marchi di Psyonix LLC. Prezzi indicativi.')}<br />
                {t.rich('<m>Modello 3D Octane</m> di <j>Jako</j>, con licenza <c>CC BY 4.0</c>; compresso per il web.', {
                  m: (s, k) => <a key={k} href="https://sketchfab.com/3d-models/octane-rocket-league-car-9910f0a5d158425bbc7deb60c7a81f69">{s}</a>,
                  j: (s, k) => <a key={k} href="https://sketchfab.com/fairlight51">{s}</a>,
                  c: (s, k) => <a key={k} href="https://creativecommons.org/licenses/by/4.0/">{s}</a>,
                })}
              </p>
              <p className="legal-links"><a href={href('/privacy')}>Privacy</a><a href={href('/termini')}>{t('Termini e condizioni')}</a></p>
            </footer>
          </div>
        </section>
      </main>

      <Dock />
      <Checkout />
      <Smooth />
    </LandingProvider>
  );
}
