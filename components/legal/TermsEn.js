import Operator, { Contact } from './Operator.js';
import { LEGAL_UPDATED_EN } from '../../lib/legal.js';

const Mail = () => <Contact missing="[the seller's email address, to be added]" />;

// English translation of TermsIt.js: change both together.
export default function TermsEn() {
  return (
    <>
      <h1>Terms and conditions</h1>
      <p className="updated">Updated on {LEGAL_UPDATED_EN}. They apply to every order placed on this site. This is a translation for convenience: if it differs from the <a href="/termini?lang=it" hrefLang="it">Italian version</a>, the Italian version applies.</p>

      <h2>1. Who sells, and what</h2>
      <p>The service is sold by:</p>
      <Operator missing="The seller’s details have not been added yet." />
      <p>Aerial offers services for the video game Rocket League: rank boosts, duo queue matches, other in-game services and coaching sessions. They are carried out by independent players (“boosters” and “coaches”) chosen by us. The contract is between you and the seller named above.</p>

      <h2>2. No link with Epic Games or Psyonix</h2>
      <p>Aerial is not affiliated with, endorsed or sponsored by Psyonix LLC or Epic Games. Rocket League, Octane and the other trademarks mentioned belong to their respective owners.</p>

      <h2>3. Risks of the service</h2>
      <p>The rules of Epic Games and Psyonix may forbid others from playing on your account. If you choose a service that requires access to your account, you know that the publisher could sanction or suspend the account, and you accept this risk. With duo queue and coaching you stay on your own account and play every match yourself. The site never asks for your Epic Games password.</p>
      <p>We do not guarantee an in-game result: the times shown are estimates, and your rank also depends on things we do not control (servers, opposing teams, changes to the game).</p>

      <h2>4. Order and price</h2>
      <p>The price you see in the summary before paying is the price you pay, in euros. The calculator gives an indication; the price of the order is recalculated by our system at the time of payment. The order is concluded when the payment goes through; the service starts after we have assigned a booster or a coach.</p>
      <p>A streamer’s link, or their name typed when you order, gives the discount shown on the page on your first order, once only. An order that was not paid, or was refunded in full, does not count. The link counts for the visit in which you open it, or for 30 days if you let us remember it. If you use more than one, the last one counts; two discounts do not add up, and nobody gets a discount with their own link. If you come from a link, your first order is credited to that streamer; otherwise you may type who sent you, if somebody did. The streamer is paid by us for the orders they send, so their link is advertising. We may switch a link off at any time, with no effect on orders already paid for.</p>

      <h2>5. Payment</h2>
      <p>You pay on Stripe’s page, by card or with one of the other methods you find there (for example PayPal, Apple Pay or Google Pay, when available). The amount is charged <b>right away</b>. If we do not find a booster or a coach for your order, we refund it in full. We neither see nor store your card or account details.</p>

      <h2>6. Confirmation and refunds</h2>
      <p>When the booster or coach has finished, you see it in your account: you can confirm, or write what is missing and the order is reopened. If you do not reply within 3 days the order closes by itself. Closing it takes away none of your rights: you can write to us afterwards too.</p>
      <p>If we do not reach the goal of the order, we refund the price of every level not delivered, to the same payment method you used. Once we start it, your bank usually credits it within 5-10 working days. To ask for a refund or report a problem, write to <Mail /> with the order number. This does not limit the rights the law gives you in any case.</p>

      <h2>7. Right of withdrawal</h2>
      <p>If you are a consumer, you generally have 14 days from the conclusion of the contract to withdraw without giving a reason (Articles 52 and following of the Italian Consumer Code).</p>
      <p>For these services, before paying you ask us to start right away. If you withdraw after the service has started, you pay for the part already carried out up to that moment, in proportion to the full service. If the service has been fully performed, you lose the right of withdrawal: you confirm this with the box you tick before paying (Article 59(a)).</p>
      <p>To withdraw, write to <Mail /> with a clear statement of your decision and the order number.</p>

      <h2>8. Your account</h2>
      <p>Give true information and keep it up to date. Keep your password safe and tell us if you think someone has access to your account: you are responsible for what is done with your credentials. You may use the service if you are at least 18, or with the approval of a parent or guardian who accepts these terms.</p>

      <h2>9. How to behave</h2>
      <p>You may not use the site or the service against the law, for fraud or to disturb others. We do not allow macros, bots or scripts: we refuse them and may suspend the account of anyone who asks for them. We may cancel and refund an order if you break these rules.</p>

      <h2>10. Liability</h2>
      <p>We are liable, within the limits of the law, for damage caused by our fault. We are not responsible for the decisions of the game’s publisher or for interruptions of its services. Nothing in these terms excludes or reduces the rights the law gives you as a consumer, or the legal guarantee.</p>

      <h2>11. Third-party content</h2>
      <p>The 3D model of the Octane is the work of Jako, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>, and was compressed for the web. The rest of the site belongs to the seller.</p>

      <h2>12. Governing law and disputes</h2>
      <p>These terms are governed by Italian law. If you are a consumer, the courts of the place where you reside or are domiciled keep jurisdiction. Before going to court, write to us: we are glad to look for a solution.</p>

      <h2>13. Changes</h2>
      <p>We may update these terms. An order follows the terms in force when you placed it. The latest version is always on this page, with the date at the top.</p>

      <h2>14. Contact</h2>
      <p>For any question: <Mail />.</p>
      <p>How we handle your data is explained in the <a href="/en/privacy">privacy notice</a>.</p>
    </>
  );
}
