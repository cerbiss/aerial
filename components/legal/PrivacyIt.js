import Operator, { Contact } from './Operator.js';
import { LEGAL_UPDATED } from '../../lib/legal.js';

// Informativa sulla privacy. The English translation is PrivacyEn.js: change both together.
export default function PrivacyIt() {
  return (
    <>
      <h1>Informativa sulla privacy</h1>
      <p className="updated">Aggiornata il {LEGAL_UPDATED}. Informativa ai sensi degli articoli 13 e 14 del Regolamento (UE) 2016/679 (GDPR).</p>

      <h2>Chi tratta i tuoi dati</h2>
      <p>Il titolare del trattamento è:</p>
      <Operator />

      <h2>Quali dati raccogliamo</h2>
      <ul>
        <li><b>Account:</b> indirizzo email, nome visualizzato e password. La password è gestita dal servizio di autenticazione e conservata in forma cifrata: noi non la vediamo.</li>
        <li><b>Ordini:</b> il servizio scelto, l’importo, il metodo di pagamento, lo stato dell’ordine, la cronologia dei suoi passaggi, il nome Epic Games che ci indichi e, se lo scrivi, il nome dello streamer che ti ha mandato. Non ti chiediamo mai la password di Epic Games sul sito.</li>
        <li><b>Lo streamer che ti ha mandato:</b> se arrivi da un link sconto o scrivi il nome di uno streamer quando ordini, quale e quando. Serve ad applicarti lo sconto e a pagare lo streamer. Se apri un link lo teniamo per quella visita, oppure 30 giorni nel browser e sul tuo account se rispondi Sì quando te lo chiediamo. In ogni caso resta scritto sull’ordine.</li>
        <li><b>Messaggi:</b> quello che scrivi nella chat di un ordine, con data e ora. Non scrivere password o codici in chat.</li>
        <li><b>Pagamenti:</b> i dati della carta o del conto che usi li inserisci direttamente sulle pagine di Stripe o del metodo che scegli (per esempio PayPal). Noi riceviamo solo l’esito e gli identificativi tecnici del pagamento, mai il numero della carta.</li>
        <li><b>Dati tecnici:</b> indirizzo IP e informazioni sul dispositivo e sul browser, registrati dal fornitore di hosting per far funzionare e proteggere il sito. Usiamo l’indirizzo IP anche per limitare le richieste ripetute (protezione da abusi).</li>
      </ul>
      <p>Non usiamo strumenti di analisi, pubblicità o profilazione, e non vendiamo i tuoi dati.</p>

      <h2>Perché li usiamo e su quale base</h2>
      <ul>
        <li><b>Eseguire il contratto</b> (art. 6.1.b): creare e proteggere il tuo account, gestire gli ordini, incassare i pagamenti, applicare lo sconto di uno streamer, assegnare un booster o un coach, assisterti e rimborsarti.</li>
        <li><b>Obblighi di legge</b> (art. 6.1.c): conservare le registrazioni contabili e fiscali delle vendite.</li>
        <li><b>Legittimo interesse</b> (art. 6.1.f): sicurezza del sito, prevenzione di frodi e abusi, difesa di un diritto in caso di contestazione, calcolo di quanto spetta allo streamer che ti ha portato qui.</li>
      </ul>
      <p>Fornire email e dati dell’ordine è necessario per usare il servizio: senza, non possiamo accettare l’ordine.</p>

      <h2>Con chi li condividiamo</h2>
      <ul>
        <li><b>Supabase</b>: database e autenticazione. I dati sono ospitati in Unione Europea (Irlanda).</li>
        <li><b>Vercel</b>: hosting del sito.</li>
        <li><b>Stripe</b> e il metodo di pagamento che scegli sulla sua pagina (per esempio <b>PayPal</b>): elaborazione dei pagamenti. Ciascuno è titolare autonomo per i dati di pagamento che raccoglie, secondo le proprie informative.</li>
        <li><b>Il booster o il coach assegnato al tuo ordine</b>: vede il lavoro da svolgere, il nome Epic Games e i messaggi della chat di quell’ordine. Non vede la tua email né i dati di pagamento. Se l’ordine passa a un altro booster o coach, i messaggi già scritti li legge lui, e chi c’era prima non li vede più.</li>
        <li><b>Lo streamer da cui arrivi</b>, per link o perché ne hai scritto il nome, e chi l’ha portato su Aerial: vedono numero, servizio, data e stato dell’ordine e quanto ci guadagnano. Non vedono il tuo nome, la tua email, il nome Epic Games né la chat.</li>
      </ul>
      <p>Vercel, Stripe e PayPal possono trattare dati anche fuori dallo Spazio economico europeo, in particolare negli Stati Uniti. Quando succede, il trasferimento si basa su una decisione di adeguatezza della Commissione europea (EU-US Data Privacy Framework) o sulle clausole contrattuali standard.</p>

      <h2>Cookie e dati salvati nel browser</h2>
      <p>Usiamo solo strumenti tecnici, necessari al funzionamento, per i quali non serve il consenso. L’unica scelta che ti chiediamo è se ricordare più a lungo lo sconto di uno streamer (aerial_da):</p>
      <ul>
        <li><b>aerial_at</b> e <b>aerial_rt</b>: cookie di sessione, creati quando accedi, per riconoscerti mentre usi l’account. Non sono leggibili dagli script della pagina (HttpOnly). Il primo dura un’ora, il secondo al massimo 30 giorni; si cancellano quando esci.</li>
        <li><b>aerial_da</b>: cookie creato solo se apri il link sconto di uno streamer. Contiene il nome del link, il momento in cui l’hai aperto e la tua risposta; serve ad applicarti lo sconto e a sapere quale streamer ti ha mandato. Si cancella quando chiudi il browser e non vale più di un giorno; solo se rispondi Sì dura 30 giorni. Per cambiare idea cancella i cookie del sito, oppure scrivici.</li>
        <li><b>aerial-quote</b> (memoria locale del browser): ricorda l’ultimo preventivo del calcolatore, così lo ritrovi quando torni.</li>
        <li><b>aerial-theme</b> e <b>aerial-lang</b> (memoria locale del browser): ricordano il tema chiaro o scuro e la lingua che hai scelto.</li>
        <li><b>aerial-thanked</b> (memoria della scheda, si cancella quando la chiudi): evita di ripetere l’animazione di conferma dell’ordine.</li>
        <li><b>aerial-email</b> (memoria locale del browser): ricorda la tua email nel modulo d’ordine, solo se acquisti senza account.</li>
      </ul>
      <p>Non usiamo cookie di analisi, di pubblicità o di profilazione. I fornitori di pagamento possono impostare i propri cookie sulle loro pagine.</p>

      <h2>Per quanto tempo li conserviamo</h2>
      <ul>
        <li>Il tuo account e i suoi dati restano finché non ne chiedi la cancellazione.</li>
        <li>I dati degli ordini e dei pagamenti restano per il tempo richiesto dagli obblighi contabili e fiscali (di norma 10 anni), anche se chiudi l’account; in quel caso li limitiamo a quanto necessario.</li>
        <li>I messaggi della chat restano insieme all’ordine a cui appartengono, perché servono a gestirlo e a risolvere eventuali contestazioni.</li>
        <li>I registri tecnici dell’hosting restano per il periodo previsto dal fornitore, di regola breve.</li>
      </ul>

      <h2>I tuoi diritti</h2>
      <p>Puoi chiederci di accedere ai tuoi dati, correggerli, cancellarli, limitarne l’uso, riceverli in un formato leggibile (portabilità) e opporti al trattamento basato sul legittimo interesse. Scrivici a <Contact />: rispondiamo entro un mese. Una parte dei dati la modifichi da solo nella pagina “Il mio account”.</p>
      <p>Se pensi che i tuoi dati non siano trattati correttamente, puoi presentare un reclamo al Garante per la protezione dei dati personali (<a href="https://www.garanteprivacy.it" rel="noopener">garanteprivacy.it</a>).</p>

      <h2>Minori</h2>
      <p>Il servizio è pensato per maggiorenni. Chi ha meno di 18 anni può usarlo solo con l’approvazione di un genitore o tutore, che si assume la responsabilità dell’acquisto. Se scopriamo di aver ricevuto dati di un minore senza questa approvazione, li cancelliamo.</p>

      <h2>Modifiche</h2>
      <p>Se cambiamo il modo in cui trattiamo i dati, aggiorniamo questa pagina e la data in alto.</p>
    </>
  );
}
