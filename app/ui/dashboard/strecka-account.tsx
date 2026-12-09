import { Effect, Result } from 'effect';
import { loadStreckaAccount } from '@/app/lib/strecka-account';
import SaldoBox from './saldo';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

export default async function StreckaAccount({ id, role }: { id: string; role: string }) {
  if (role === 'Inaktiv' || role === 'Utesluten') return null;

  const result = await Effect.runPromise(loadStreckaAccount(id).pipe(Effect.result));
  if (Result.isFailure(result)) {
    reportUnexpectedError(result.failure);
    return <p>Saldot och koderna kunde inte laddas. Ladda om sidan för att försöka igen.</p>;
  }

  const account = result.success;
  if (!account) return null;

  return (
    <>
      {account.streckCount !== null && (
        <SaldoBox
          balance={account.balance}
          streckCount={account.streckCount}
          swishNumber={account.swishNumber}
        />
      )}
      {(account.showSkold || account.showFlipper) && (
        <div className="grid grid-cols-2 gap-3">
          {account.showSkold && <AccessCode label="Kod till Skölden" code={account.skoldCode} />}
          {account.showFlipper && (
            <AccessCode label="Kod till Flipper" code={account.flipperCode} />
          )}
        </div>
      )}
    </>
  );
}

function AccessCode({ label, code }: { label: string; code: string | null }) {
  return (
    <div className="w-full min-w-0 break-words rounded-lg border border-gray-300 bg-surface-light p-4 text-center text-text-light shadow-md dark:border-gray-600 dark:bg-surface-dark">
      <p className="text-sm font-medium text-gray-600 dark:text-gray-300">{label}:</p>
      <p className="mt-2 text-xl font-bold tabular-nums">{code || 'Saknas'}</p>
    </div>
  );
}
