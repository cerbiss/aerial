'use client';
import { useEffect, useState } from 'react';

// Call toast('Saved.') or toast('It failed.', true) from any client component; <Toaster /> (in the
// layout) shows it. One message at a time, announced to screen readers.
const listeners = new Set();
export const toast = (message, isError = false) => listeners.forEach(l => l({ message, isError, id: Math.random() }));

export default function Toaster() {
  const [t, setT] = useState(null);
  useEffect(() => { listeners.add(setT); return () => listeners.delete(setT); }, []);
  useEffect(() => {
    if (!t) return undefined;
    const id = setTimeout(() => setT(null), t.isError ? 6000 : 3200);
    return () => clearTimeout(id);
  }, [t]);
  return <div className={`toast${t ? ' show' : ''}${t && t.isError ? ' err' : ''}`} role="status" aria-live="polite">{t ? t.message : ''}</div>;
}
