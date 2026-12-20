import Image from 'next/image';
import './landing.css';
import Mark, { Wordmark } from '../components/Mark.js';
import LandingProvider from '../components/landing/LandingProvider.js';
import Header from '../components/landing/Header.js';
import Swatches from '../components/landing/Swatches.js';
import Steps from '../components/landing/Steps.js';
import Calculator from '../components/landing/Calculator.js';
import Faq from '../components/landing/Faq.js';
import Dock from '../components/landing/Dock.js';
import Checkout from '../components/landing/Checkout.js';
import Smooth from '../components/landing/Smooth.js';
import SceneLoader from '../components/landing/SceneLoader.js';
import { Words } from '../components/landing/Words.js';
import { ViewHeadline } from '../components/landing/Split.js';
import { PresetButton, PlanButton, QuoteCard } from '../components/landing/Buttons.js';

export const metadata = { alternates: { canonical: '/' } };

const H1 = 'Sali di rango, senza grindare.';

// The home page. Everything that is plain content is rendered on the server and arrives as HTML; the
// calculator, checkout, header, FAQ, steps and the 3D car are small client components that take over after.
export default function Home() {
  return (
    <LandingProvider>
      <SceneLoader />
      <a className="skip" href="#main">Vai al contenuto</a>
      <Header />

      <main id="main" tabIndex={-1}>
        {/* HERO */}
        <section id="hero" data-anchors="hero" data-label="Panoramica">
          <div className="drag-zone" id="drag" aria-hidden="true" />
          <div className="wrap hero-top">
            <h1 className="split auto" id="h1" aria-label={H1}><Words text={H1} /></h1>
          </div>
          <Image className="car-still" src="/car.webp" width={954} height={631} alt="" preload sizes="(max-width: 960px) 88vw, 700px" />
          <div className="wrap hero-bottom">
            <div className="hero-copy fade-in">
              <p className="lead">Giocatori Gran Campione e SSL salgono per te, giocano con te o ti allenano. Da Bronzo a SSL, dall’1v1 al 3v3, su PC e console.</p>
              <div className="ctas">
                <a className="btn btn-blue" href="#price">Calcola il boost</a>
                <a className="btn btn-line" href="#services">Vedi i servizi</a>
              </div>
              <p className="micro">Da 1 € a livello. Paghi solo quando un booster accetta.</p>
            </div>
            <Swatches />
          </div>
        </section>

        {/* PROOF */}
        <section id="proof" data-anchors="proof" data-label="Perché Aerial" aria-label="Perché Aerial">
          <div className="wrap block">
            <div className="facts">
              <div className="fact"><h3>Solo booster GC e SSL</h3><p>Ogni booster è verificato Gran Campione o superiore.</p></div>
              <div className="fact"><h3>Pausa quando vuoi</h3><p>Vuoi giocare stasera? Metti in pausa, il booster riprende dopo.</p></div>
              <div className="fact"><h3>Rimborso per livello</h3><p>Quello che non consegniamo ti viene rimborsato in automatico.</p></div>
              <div className="fact"><h3>Offline, nella tua regione</h3><p>“Appari offline” resta attivo e il booster gioca dalla tua regione.</p></div>
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section id="services" data-anchors="services" data-label="Servizi">
          <div className="wrap two">
            <div className="right block">
              <h2 className="h2">Scegli come salire</h2>
              <p className="lead" style={{ marginTop: 18 }}>Passa il controller, oppure tienilo e gioca in coda con un pro.</p>
              <div className="svc-main">
                <article className="svc-card">
                  <h3>Boost di rango</h3>
                  <p className="svc-price"><small>da</small> 1 € <small>a livello</small></p>
                  <p className="svc-desc">Un booster gioca sul tuo account, offline, fino al rango che hai scelto.</p>
                  <PresetButton duo={false}>Calcola un boost di rango</PresetButton>
                </article>
                <article className="svc-card">
                  <h3>Coda in duo</h3>
                  <p className="svc-price"><small>da</small> 1,35 € <small>a livello</small></p>
                  <p className="svc-desc">Tieni il tuo account e gioca ogni partita insieme a un Gran Campione.</p>
                  <PresetButton duo>Calcola un boost in duo</PresetButton>
                </article>
              </div>
              <p className="svc-more">Disponibili anche</p>
              <ul className="svc">
                <li><h3>Boost di vittorie</h3><p>Vittorie per le ricompense stagionali e le sfide.</p><span className="price">da 1 €<small>a vittoria</small></span></li>
                <li><h3>Partite di piazzamento</h3><p>Inizia la stagione al rango che ti spetta.</p><span className="price">da 19 €<small>tutte e 10 le partite</small></span></li>
                <li><h3>Carry nei tornei</h3><p>Un compagno pro per i tornei in calendario.</p><span className="price">da 9 €<small>a vittoria</small></span></li>
              </ul>
            </div>
          </div>
        </section>

        {/* PROCESS (pinned while the car drives across) */}
        <section id="process" data-anchors="process-a,process-b" data-label="Come funziona">
          <div className="sticky">
            <div className="wrap">
              <div className="proc-head">
                <h2 className="h2">Come funziona un ordine</h2>
                <p className="lead" style={{ maxWidth: '22em' }}>Niente avanti e indietro su Discord. L’ordine procede da solo e puoi seguire ogni partita.</p>
              </div>
              <Steps />
            </div>
          </div>
        </section>

        {/* CALCULATOR */}
        <section id="price" data-anchors="price" data-label="Calcola il boost">
          <div className="wrap two">
            <div className="right block">
              <Calculator />
            </div>
          </div>
        </section>

        {/* COACHING */}
        <section id="coaching" data-anchors="coaching" data-label="Coaching">
          <div className="wrap block">
            <h2 className="h2">Oppure migliora tu</h2>
            <p className="lead" style={{ marginTop: 18 }}>Gli stessi giocatori ti allenano dal vivo. Analisi dei replay e un piano che puoi continuare a usare.</p>
            <div className="plans">
              <article className="plan">
                <div className="plan-top"><h3>Sessione singola</h3></div>
                <div className="cost">19 € <small>un’ora</small></div>
                <ul><li>Un’ora dal vivo, in chiamata vocale</li><li>Un replay analizzato</li><li>Esercizi per la settimana</li></ul>
                <PlanButton plan="single" className="btn-line">Prenota una sessione</PlanButton>
              </article>
              <article className="plan pick">
                <div className="plan-top"><h3>Cinque sessioni</h3></div>
                <div className="cost">85 € <small>17 € a sessione</small></div>
                <p className="save-tag">Risparmi 10 € rispetto a cinque sessioni singole</p>
                <ul><li>Cinque sessioni dal vivo</li><li>Analisi dei replay illimitate</li><li>Un piano di allenamento settimanale</li><li>Chat con il coach tra una sessione e l’altra</li></ul>
                <PlanButton plan="five" className="btn-blue">Prenota cinque sessioni</PlanButton>
              </article>
              <article className="plan">
                <div className="plan-top"><h3>Stagione</h3></div>
                <div className="cost">99 € <small>al mese</small></div>
                <p className="save-tag muted-tag">Circa 23 € a settimana</p>
                <ul><li>Una sessione ogni settimana</li><li>Dieci partite in duo al mese</li><li>Preparazione ai tornei</li><li>Prima scelta sugli orari</li></ul>
                <PlanButton plan="season" className="btn-line">Inizia una stagione</PlanButton>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" data-anchors="faq" data-label="Domande">
          <div className="wrap two">
            <div className="left block">
              <h2 className="h2">Domande</h2>
              <Faq />
            </div>
          </div>
        </section>

        {/* CTA */}
        <section id="cta" data-anchors="cta" data-label="Inizia">
          <div className="wrap">
            <ViewHeadline id="ctaTitle" text="La prossima stagione, più in alto." />
          </div>
          <div className="wrap cta-bottom">
            <QuoteCard />
            <footer>
              <a className="brand" href="#hero" aria-label="Aerial, torna su"><Mark id="mk-foot" /><Wordmark /></a>
              <p>
                Aerial non è affiliato, approvato o sponsorizzato da Psyonix LLC o Epic Games. Rocket League e Octane sono marchi di Psyonix LLC. Prezzi indicativi.<br />
                <a href="https://sketchfab.com/3d-models/octane-rocket-league-car-9910f0a5d158425bbc7deb60c7a81f69">Modello 3D Octane</a> di <a href="https://sketchfab.com/fairlight51">Jako</a>, con licenza <a href="http://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; compresso per il web.
              </p>
              <p className="legal-links"><a href="/privacy">Privacy</a><a href="/termini">Termini e condizioni</a></p>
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
