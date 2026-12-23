import { OPERATOR, OPERATOR_READY } from '../../lib/legal.js';

// The "who are we" block of the legal pages. When the details have not been set yet it says so, loudly.
export default function Operator({ missing }) {
  if (!OPERATOR_READY) {
    return (
      <p className="legal-missing" role="note">
        {missing || <><b>Dati del titolare non ancora inseriti.</b> Impostare LEGAL_NAME, LEGAL_EMAIL e LEGAL_ADDRESS nell’ambiente di hosting e ripubblicare il sito prima di metterlo online.</>}
      </p>
    );
  }
  return (
    <p className="legal-who">
      <b>{OPERATOR.name}</b><br />
      {OPERATOR.address}<br />
      {OPERATOR.vat ? <>{OPERATOR.vat}<br /></> : null}
      <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
    </p>
  );
}

export function Contact({ missing = '[indirizzo email del titolare, da inserire]' }) {
  return OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <b>{missing}</b>;
}
