'use client';
import { useSearchParams } from 'next/navigation';

// The payment did not go through: the customer closed the payment page, or the provider refused (?errore).
export function CanceledText({ failed }) {
  return failed ? (
    <>
      <h1>Il pagamento non è andato a buon fine</h1>
      <p>Non ti è stato addebitato nulla. Riprova, oppure scegli l’altro metodo di pagamento.</p>
    </>
  ) : (
    <>
      <h1>Pagamento annullato</h1>
      <p>Non ti è stato addebitato nulla. Il tuo preventivo è ancora salvato: puoi riprovare quando vuoi.</p>
    </>
  );
}

export default function CanceledMessage() {
  const query = useSearchParams();
  return <CanceledText failed={query.has('errore')} />;
}
