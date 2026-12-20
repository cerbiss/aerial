import SiteHeader from '../../../components/SiteHeader.js';
import SiteFooter from '../../../components/SiteFooter.js';
import Operator, { Contact } from '../../../components/legal/Operator.js';
import { LEGAL_UPDATED } from '../../../lib/legal.js';

export const metadata = {
  title: 'Termini e condizioni',
  description: 'Come funzionano gli ordini su Aerial: pagamento, rimborsi, diritto di recesso, regole e rischi.',
  alternates: { canonical: '/termini' },
};

export default function Termini() {
  return (
    <>
      <SiteHeader />
      <main className="legal">
        <article className="card">
          <h1>Termini e condizioni</h1>
          <p className="updated">Aggiornati il {LEGAL_UPDATED}. Valgono per ogni ordine fatto su questo sito.</p>

          <h2>1. Chi vende e che cosa</h2>
          <p>Il servizio è venduto da:</p>
          <Operator />
          <p>Aerial offre servizi per il videogioco Rocket League: boost di rango, partite in coda in duo, altri servizi di gioco e sessioni di coaching. Li svolgono giocatori indipendenti (“booster” e “coach”) scelti da noi. Il contratto è tra te e il venditore indicato qui sopra.</p>

          <h2>2. Nessun legame con Epic Games o Psyonix</h2>
          <p>Aerial non è affiliato, approvato o sponsorizzato da Psyonix LLC o da Epic Games. Rocket League, Octane e gli altri marchi citati appartengono ai rispettivi proprietari.</p>

          <h2>3. Rischi del servizio</h2>
          <p>Le regole di Epic Games e Psyonix possono vietare che altri giochino sul tuo account. Se scegli un servizio che richiede l’accesso al tuo account, sai che l’account potrebbe essere sanzionato o sospeso dall’editore, e accetti questo rischio. Con la coda in duo e con il coaching resti sul tuo account e giochi tu ogni partita. Il sito non ti chiede mai la password di Epic Games.</p>
          <p>Non garantiamo un risultato di gioco: i tempi indicati sono stime e il rango dipende anche da cose che non controlliamo (server, squadre avversarie, modifiche al gioco).</p>

          <h2>4. Ordine e prezzo</h2>
          <p>Il prezzo che vedi nel riepilogo prima di pagare è quello che paghi, in euro. Il calcolatore dà un’indicazione; il prezzo dell’ordine viene ricalcolato dal nostro sistema al momento del pagamento. L’ordine è concluso quando il pagamento viene autorizzato; il servizio parte quando un booster o un coach lo accetta.</p>

          <h2>5. Pagamento</h2>
          <p>Paghi con carta, Apple Pay, Google Pay o PayPal, sulle pagine di Stripe o PayPal. All’inizio l’importo viene solo <b>bloccato</b> (autorizzato) sul tuo metodo di pagamento. Lo addebitiamo quando un booster o un coach accetta l’ordine. Se nessuno lo accetta, il blocco viene annullato e non paghi nulla. Non vediamo e non conserviamo i dati della tua carta.</p>

          <h2>6. Rimborsi</h2>
          <p>Se non raggiungiamo l’obiettivo dell’ordine, ti rimborsiamo il prezzo di ogni livello non consegnato, con lo stesso metodo di pagamento che hai usato. Per chiedere un rimborso o segnalare un problema scrivi a <Contact /> indicando il numero dell’ordine. Questo non limita i diritti che la legge ti riconosce in ogni caso.</p>

          <h2>7. Diritto di recesso</h2>
          <p>Se sei un consumatore, hai in generale 14 giorni dalla conclusione del contratto per recedere senza spiegare il motivo (artt. 52 e seguenti del Codice del consumo).</p>
          <p>Per questi servizi, prima di pagare ci chiedi di iniziare subito. Se recedi dopo che il servizio è iniziato, paghi la parte già svolta fino a quel momento, in proporzione al servizio completo. Se il servizio è stato eseguito completamente, perdi il diritto di recesso: lo confermi con la casella che spuntiamo insieme prima del pagamento (art. 59, lettera a).</p>
          <p>Per recedere scrivi a <Contact /> con una dichiarazione chiara della tua decisione e il numero dell’ordine.</p>

          <h2>8. Il tuo account</h2>
          <p>Dai dati veri e tienili aggiornati. Custodisci la password e avvisaci se pensi che qualcuno abbia accesso al tuo account: rispondi delle attività fatte con le tue credenziali. Puoi usare il servizio se hai almeno 18 anni, oppure con l’approvazione di un genitore o tutore che accetta questi termini.</p>

          <h2>9. Come ci si comporta</h2>
          <p>Non puoi usare il sito o il servizio contro la legge, per frodi o per disturbare altri. Non ammettiamo macro, bot o script: li rifiutiamo e possiamo sospendere l’account di chi li chiede. Possiamo annullare un ordine e rimborsarlo se violi queste regole.</p>

          <h2>10. Responsabilità</h2>
          <p>Rispondiamo nei limiti di legge dei danni causati da nostra colpa. Non siamo responsabili delle decisioni dell’editore del gioco, né di interruzioni dei suoi servizi. Niente in questi termini esclude o riduce i diritti che la legge ti riconosce come consumatore, né la garanzia legale.</p>

          <h2>11. Contenuti di terzi</h2>
          <p>Il modello 3D della Octane è opera di Jako, con licenza <a href="http://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>, ed è stato compresso per il web. Il resto del sito appartiene al venditore.</p>

          <h2>12. Legge applicabile e controversie</h2>
          <p>Questi termini sono regolati dalla legge italiana. Se sei un consumatore resta ferma la competenza del giudice del luogo in cui risiedi o hai il domicilio. Prima di rivolgerti a un giudice, scrivici: cerchiamo volentieri una soluzione.</p>

          <h2>13. Modifiche</h2>
          <p>Possiamo aggiornare questi termini. Un ordine segue i termini in vigore quando l’hai fatto. Trovi sempre l’ultima versione su questa pagina, con la data in alto.</p>

          <h2>14. Contatti</h2>
          <p>Per qualsiasi domanda: <Contact />.</p>
          <p>Come trattiamo i tuoi dati lo trovi nell’<a href="/privacy">informativa sulla privacy</a>.</p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
