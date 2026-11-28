import { CurrencyDollarIcon } from '@heroicons/react/24/outline';
import {
  fetchBalanceByID,
  getFlipperCode,
  getNumStreckUser,
  getSkoldCode,
  getSwishNumber,
} from '@/app/lib/data';
import Link from 'next/link';
// wiiii

export default async function Flipper_kod({ id, role }: { id: string; role: string }) {
  if (role === 'Qnekt' || role === 'Killing' || role === 'Inaktiv' || role === 'Utesluten') {
    return <div></div>;
  }

  let fk = await getFlipperCode();

  return (
    <div className="w-full min-w-0 break-words rounded-lg border border-gray-300 bg-surface-light p-4 text-center text-text-light shadow-md dark:border-gray-600 dark:bg-surface-dark dark:text-text-dark">
      <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Kod till Flipper: </p>
      <p className="mt-2 text-xl font-bold tabular-nums">{fk?.value ? fk.value : 'Saknas'}</p>
    </div>
  );
}
