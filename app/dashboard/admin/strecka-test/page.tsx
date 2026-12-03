import { notFound } from 'next/navigation';
import { testStreckPurchase } from '@/app/lib/streck-test-action';
import { canTestStreck } from '@/app/lib/streck-test-access';
import { Strecka } from '@/app/ui/dashboard/buttons';

export default async function StreckTestPage() {
  if (!(await canTestStreck())) notFound();

  return (
    <main className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-semibold">Testa Strecka</h1>
      <p className="rounded-md bg-amber-100 p-3 text-sm text-amber-950">
        Testkonto med 100 kr och 20 kr per streck. Ditt riktiga saldo och din historik påverkas
        inte.
      </p>
      <Strecka role="Marskalk" testPurchaseAction={testStreckPurchase} />
    </main>
  );
}
