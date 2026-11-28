import { fetchBalanceByID, getNumStreckUser, getSwishNumber } from '@/app/lib/data';

export default async function SaldoBox({ id, role }: { id: string, role: string }) {
  const balance = await fetchBalanceByID(id);
  const num_streck = await getNumStreckUser(id);

  if (!balance) {
    return (
      <div>
        Hittade inte ditt saldo...
      </div>
    );
  }

  if (!num_streck) {
    return (
      <div>
        Hittade inte ditt saldo...
      </div>
    );
  }

  if (role === "Killing" || role === "Inaktiv" || role === "Utesluten") {
    return (
      <div>
      </div>
    )
  }

  let sn = await getSwishNumber();

  const swishNumber = sn?.value?.replace(/[\s-]/g, '') ?? '';
  const swishPayee = swishNumber.startsWith('0')
    ? `46${swishNumber.slice(1)}`
    : swishNumber.replace(/^\+/, '');
  const swishUrl = swishPayee
    ? `https://app.swish.nu/1/p/sw/?sw=${encodeURIComponent(swishPayee)}&amt=200.00&cur=SEK&msg=${encodeURIComponent('streck')}&edit=amt,msg`
    : '#';

  return (
    <div className="w-full min-w-0 break-words rounded-lg border border-gray-300 bg-surface-light p-4 text-center text-text-light shadow-md dark:border-gray-600 dark:bg-surface-dark dark:text-text-dark">
      <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Strecka av dig till</p>
      {swishNumber ? (
        <a
          href={swishUrl}
          className="inline-flex min-h-[44px] items-center text-lg font-semibold tabular-nums underline underline-offset-4 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {swishNumber}
        </a>
      ) : (
        <p className="py-2">Swishnummer saknas</p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-4 border-t border-gray-300 pt-4 dark:border-gray-600">
        <div className="min-w-0">
          <dt className="text-sm font-medium text-gray-600 dark:text-gray-300">Ditt saldo</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">{balance.balance !== null ? `${balance.balance} kr` : '—'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-medium text-gray-600 dark:text-gray-300">Antal streck</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">{num_streck.streck_count !== null ? `${num_streck.streck_count}` : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}
