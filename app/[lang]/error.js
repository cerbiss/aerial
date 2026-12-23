'use client';
import { useEffect } from 'react';
import Fallback from '@/components/Fallback.js';
import { useLang } from '@/components/LangProvider.js';

// Shown when a page crashes while rendering. The visitor can try again without losing the tab.
export default function Error({ error, reset }) {
  const { t, href } = useLang();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <Fallback title={t('Qualcosa è andato storto')} text={t('Si è verificato un errore imprevisto. Riprova: di solito basta questo.')} home={href('/')}>
      <button type="button" className="fb-btn" onClick={reset}>{t('Riprova')}</button>
    </Fallback>
  );
}
