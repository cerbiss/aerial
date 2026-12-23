'use client';
import { useSearchParams } from 'next/navigation';
import { useLang } from '@/components/LangProvider.js';

// The payment did not go through: the customer closed the payment page, or the provider refused (?errore).
export function CanceledText({ failed }) {
  const { t } = useLang();
  return failed ? (
    <>
      <h1>{t('Il pagamento non è andato a buon fine')}</h1>
      <p>{t('Non ti è stato addebitato nulla. Riprova, oppure scegli l’altro metodo di pagamento.')}</p>
    </>
  ) : (
    <>
      <h1>{t('Pagamento annullato')}</h1>
      <p>{t('Non ti è stato addebitato nulla. Il tuo preventivo è ancora salvato: puoi riprovare quando vuoi.')}</p>
    </>
  );
}

export default function CanceledMessage() {
  const query = useSearchParams();
  return <CanceledText failed={query.has('errore')} />;
}
