import Operator, { Contact } from './Operator.js';
import { LEGAL_UPDATED } from '../../lib/legal.js';

// Termini e condizioni. The English translation is TermsEn.js: change both together.
export default function TermsIt() {
  return (
    <>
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
      <p>Il prezzo che vedi nel riepilogo prima di pagare è quello che paghi, in euro. Il calcolatore dà un’indicazione; il prezzo dell’ordine viene ricalcolato dal nostro sistema al momento del pagamento. L’ordine è concluso quando il pagamento va a buon fine; il servizio parte dopo che abbiamo assegnato un booster o un coach.</p>
      <p>Il link di uno streamer, o il suo nome scritto quando ordini, dà lo sconto indicato nella pagina sul tuo primo ordine, una volta sola. Un ordine non pagato o rimborsato per intero non conta. Il link vale per la visita in cui lo apri, oppure per 30 giorni se accetti di farlo ricordare. Se ne usi più di uno vale l’ultimo; due sconti non si sommano, e nessuno ha lo sconto con il proprio link. Se arrivi da un link il tuo primo ordine è attribuito a quello streamer; altrimenti puoi scrivere tu chi ti ha mandato, se qualcuno l’ha fatto. Per gli ordini che ci manda, lo streamer riceve da noi un compenso: il suo link è quindi una pubblicità. Possiamo spegnere un link in qualsiasi momento, senza effetti sugli ordini già pagati.</p>

      <h2>5. Pagamento</h2>
      <p>Paghi sulla pagina di Stripe, con carta o con uno degli altri metodi che trovi lì (per esempio PayPal, Apple Pay o Google Pay, quando sono disponibili). L’importo viene addebitato <b>subito</b>. Se non troviamo un booster o un coach per il tuo ordine, te lo rimborsiamo per intero. Non vediamo e non conserviamo i dati della tua carta o del tuo conto.</p>

      <h2>6. Conferma e rimborsi</h2>
      <p>Quando il booster o il coach ha finito, lo vedi nel tuo account: puoi confermare oppure scrivere che cosa manca, e l’ordine si riapre. Se non rispondi entro 3 giorni l’ordine si chiude da solo. La chiusura non toglie nessuno dei tuoi diritti: puoi scriverci anche dopo.</p>
      <p>Se non raggiungiamo l’obiettivo dell’ordine, ti rimborsiamo il prezzo di ogni livello non consegnato, con lo stesso metodo di pagamento che hai usato. Dal momento in cui lo avviamo, la banca lo accredita di solito in 5-10 giorni lavorativi. Per chiedere un rimborso o segnalare un problema scrivi a <Contact /> indicando il numero dell’ordine. Questo non limita i diritti che la legge ti riconosce in ogni caso.</p>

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
    </>
  );
}
