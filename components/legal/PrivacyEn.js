import Operator, { Contact } from './Operator.js';
import { LEGAL_UPDATED_EN } from '../../lib/legal.js';

const Mail = () => <Contact missing="[the controller's email address, to be added]" />;

// English translation of PrivacyIt.js: change both together.
export default function PrivacyEn() {
  return (
    <>
      <h1>Privacy notice</h1>
      <p className="updated">Updated on {LEGAL_UPDATED_EN}. Notice under Articles 13 and 14 of Regulation (EU) 2016/679 (GDPR). This is a translation for convenience: if it differs from the <a href="/privacy?lang=it" hrefLang="it">Italian version</a>, the Italian version applies.</p>

      <h2>Who processes your data</h2>
      <p>The data controller is:</p>
      <Operator missing="The seller’s details have not been added yet." />

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> email address, display name and password. The password is handled by the authentication service and stored encrypted: we never see it.</li>
        <li><b>Orders:</b> the service you chose, the amount, the payment method, the state of the order, the history of its steps, the Epic Games name you give us and, if you type it, the name of the streamer who sent you. We never ask for your Epic Games password on the site.</li>
        <li><b>The streamer who sent you:</b> if you come from a discount link or type a streamer’s name when you order, which one and when. It is used to give you the discount and to pay the streamer. If you open a link we keep it for that visit, or for 30 days in your browser and on your account if you answer Yes when we ask. In any case it stays written on the order.</li>
        <li><b>Messages:</b> what you write in the chat of an order, with date and time. Do not write passwords or codes in the chat.</li>
        <li><b>Payments:</b> you enter the details of the card or account you use directly on the pages of Stripe or of the method you choose (for example PayPal). We only receive the outcome and the technical identifiers of the payment, never the card number.</li>
        <li><b>Technical data:</b> IP address and information about your device and browser, recorded by the hosting provider to run and protect the site. We also use the IP address to limit repeated requests (protection from abuse).</li>
      </ul>
      <p>We use no analytics, advertising or profiling tools, and we do not sell your data.</p>

      <h2>Why we use it and on what basis</h2>
      <ul>
        <li><b>To perform the contract</b> (Art. 6(1)(b)): create and protect your account, handle orders, collect payments, apply a streamer’s discount, assign a booster or a coach, help you and refund you.</li>
        <li><b>Legal obligations</b> (Art. 6(1)(c)): keep accounting and tax records of sales.</li>
        <li><b>Legitimate interest</b> (Art. 6(1)(f)): security of the site, prevention of fraud and abuse, defence of a right in case of a dispute, working out what is due to the streamer who brought you here.</li>
      </ul>
      <p>Giving us your email and the order details is necessary to use the service: without them we cannot accept the order.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li><b>Supabase</b>: database and authentication. The data is hosted in the European Union (Ireland).</li>
        <li><b>Vercel</b>: hosting of the site.</li>
        <li><b>Stripe</b> and the payment method you choose on its page (for example <b>PayPal</b>): payment processing. Each is an independent controller for the payment data it collects, under its own notices.</li>
        <li><b>The booster or coach assigned to your order</b>: sees the work to do, the Epic Games name and the chat messages of that order. They do not see your email or your payment details. If the order moves to another booster or coach, the new one reads the messages already written and the previous one no longer sees them.</li>
        <li><b>The streamer you come from</b>, through a link or because you typed their name, and whoever brought them to Aerial: they see the number, service, date and state of the order and what they earn from it. They do not see your name, your email, your Epic Games name or the chat.</li>
      </ul>
      <p>Vercel, Stripe and PayPal may process data outside the European Economic Area, in particular in the United States. When that happens, the transfer relies on an adequacy decision of the European Commission (EU-US Data Privacy Framework) or on standard contractual clauses.</p>

      <h2>Cookies and data saved in your browser</h2>
      <p>We only use technical tools that the site needs to work, for which no consent is required. The one choice we ask you to make is whether to remember a streamer’s discount for longer (aerial_da):</p>
      <ul>
        <li><b>aerial_at</b> and <b>aerial_rt</b>: session cookies, created when you sign in, to recognise you while you use the account. Scripts on the page cannot read them (HttpOnly). The first lasts one hour, the second at most 30 days; they are deleted when you sign out.</li>
        <li><b>aerial_da</b>: a cookie created only if you open a streamer’s discount link. It holds the name of the link, the moment you opened it and your answer; it is used to give you the discount and to know which streamer sent you. It is deleted when you close the browser and never counts for more than a day; it lasts 30 days only if you answer Yes. To change your mind, delete the site’s cookies or write to us.</li>
        <li><b>aerial-quote</b> (browser local storage): remembers the last quote from the calculator, so it is there when you come back.</li>
        <li><b>aerial-theme</b> and <b>aerial-lang</b> (browser local storage): remember the light or dark theme and the language you chose.</li>
        <li><b>aerial-thanked</b> (tab storage, deleted when you close the tab): avoids repeating the order confirmation animation.</li>
        <li><b>aerial-email</b> (browser local storage): remembers your email in the order form, only if you buy without an account.</li>
      </ul>
      <p>We use no analytics, advertising or profiling cookies. The payment providers may set their own cookies on their pages.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account and its data stay until you ask us to delete them.</li>
        <li>Order and payment data stay for as long as accounting and tax rules require (normally 10 years), even if you close the account; in that case we reduce them to what is necessary.</li>
        <li>Chat messages stay with the order they belong to, because they are needed to handle it and to settle any dispute.</li>
        <li>The hosting provider’s technical logs stay for the period the provider sets, usually short.</li>
      </ul>

      <h2>Your rights</h2>
      <p>You can ask us to access, correct or delete your data, to restrict its use, to receive it in a readable format (portability), and you can object to processing based on legitimate interest. Write to <Mail />: we reply within one month. Some of the data you can change yourself on the “My account” page.</p>
      <p>If you think your data is not being handled correctly, you can lodge a complaint with the Italian data protection authority (<a href="https://www.garanteprivacy.it" rel="noopener">garanteprivacy.it</a>).</p>

      <h2>Minors</h2>
      <p>The service is meant for adults. Anyone under 18 may use it only with the approval of a parent or guardian, who takes responsibility for the purchase. If we find we have received data from a minor without that approval, we delete it.</p>

      <h2>Changes</h2>
      <p>If we change how we process data, we update this page and the date at the top.</p>
    </>
  );
}
