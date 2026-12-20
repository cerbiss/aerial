// Small pieces shared by the account pages. Plain components, no state: text from the server is
// always rendered by React as text.
import { STATUS_CUSTOMER } from '@/lib/client.js';

export function Badge({ status, labels = STATUS_CUSTOMER }) {
  return <span className={'badge st-' + status}>{labels[status] || status}</span>;
}

// The message under a form. It exists only while there is a message, so the CSS shake plays each time one appears.
export function FormError({ children }) {
  return children ? <div className="msg err" role="alert">{children}</div> : null;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

// A fetch that failed: what the server said, and a button that asks again.
export function LoadError({ error, onRetry }) {
  return (
    <div className="empty loaderr" role="alert">
      <p>{error && error.message ? error.message : 'Qualcosa è andato storto. Riprova.'}</p>
      <button type="button" className="btn btn-sm" onClick={onRetry}>Riprova</button>
    </div>
  );
}

// Grey placeholders with the shape of what is coming, so the page does not jump when it arrives.
export function OrderSkeletons({ count = 2 }) {
  return (
    <>
      <p className="sr-only" role="status">Caricamento…</p>
      {Array.from({ length: count }, (_, i) => (
        <div className="order skel-order" key={i} aria-hidden="true">
          <span className="skel skel-70" />
          <span className="skel skel-45" />
          <span className="skel" />
        </div>
      ))}
    </>
  );
}

export function FieldSkeletons({ count = 2 }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, i) => <span className="skel skel-field" key={i} />)}
    </div>
  );
}
