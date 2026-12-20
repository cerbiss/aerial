import { Fragment } from 'react';

// A headline cut into words that rise out of a mask. The words are in the server HTML, so the headline
// is there before any script runs; the rise itself is a CSS animation (see .split in landing.css).
export function Words({ text }) {
  return text.trim().split(/\s+/).map((w, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span className="w" aria-hidden="true"><span style={{ '--d': `${(i * 0.07).toFixed(2)}s` }}>{w}</span></span>
    </Fragment>
  ));
}
