'use client';
import { useEffect } from 'react';
import Fallback from '../components/Fallback.js';

// Shown when a page crashes while rendering. The visitor can try again without losing the tab.
export default function Error({ error, reset }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <Fallback title="Qualcosa è andato storto" text="Si è verificato un errore imprevisto. Riprova: di solito basta questo.">
      <button type="button" className="fb-btn" onClick={reset}>Riprova</button>
    </Fallback>
  );
}
