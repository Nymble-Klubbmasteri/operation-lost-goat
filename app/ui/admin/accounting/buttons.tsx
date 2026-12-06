'use client';

import { useRef, useState, useTransition } from 'react';
import { refundStreck, setBalance, updateBalance } from '@/app/lib/accounting-actions';
import { MinusIcon, PencilIcon, PlusIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';

export function AdjustBalanceButton({ userId }: { userId: string }) {
  return <BalanceButton userId={userId} />;
}

export function SetBalanceButton({ userId, balance }: { userId: string; balance: number }) {
  return <BalanceButton userId={userId} currentBalance={balance} />;
}

function BalanceButton({ userId, currentBalance }: { userId: string; currentBalance?: number }) {
  const setting = currentBalance !== undefined;
  const label = setting ? 'Sätt saldo' : 'Justera saldo';
  const Icon = setting ? PencilIcon : PlusIcon;
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [expectedBalance, setExpectedBalance] = useState<number>();

  const [pending, startTransition] = useTransition();
  const operationId = useRef<string | null>(null);

  function handleUpdate() {
    const id = (operationId.current ??= crypto.randomUUID());
    startTransition(async () => {
      try {
        const result =
          expectedBalance === undefined
            ? await updateBalance(userId, amount, id)
            : await setBalance(userId, amount, expectedBalance, id);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        operationId.current = null;
        setAmount('');
        setOpen(false);
        toast.success('Saldo uppdaterat!');
      } catch {
        toast.error('Kunde inte bekräfta uppdateringen. Försök igen.');
      }
    });
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          setExpectedBalance(currentBalance);
          if (currentBalance !== undefined) {
            setAmount(String(currentBalance));
            operationId.current = null;
          }
          setOpen(true);
        }}
        className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white p-2 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
      >
        <Icon className="w-5" />
        {setting && label}
      </button>
      {open && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-30">
          <div className="flex flex-col gap-2 rounded-lg bg-white p-6 text-gray-900 shadow-lg dark:bg-gray-800 dark:text-gray-100">
            <h2 className="text-lg font-semibold">{label}</h2>
            <input
              type="number"
              aria-label={setting ? 'Nytt saldo i kronor' : 'Ändring i kronor'}
              className="border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
              placeholder="Belopp"
              value={amount}
              disabled={pending}
              onChange={(e) => {
                operationId.current = null;
                setAmount(e.target.value);
              }}
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={handleUpdate}
                disabled={pending}
                className="rounded-md bg-green-600 px-4 py-2 text-white hover:bg-green-500 dark:bg-green-700 dark:hover:bg-green-600"
              >
                {pending ? 'Uppdaterar…' : 'Uppdatera'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={pending}
                className="rounded-md bg-gray-400 px-4 py-2 text-white hover:bg-gray-300 dark:bg-gray-600 dark:hover:bg-gray-500"
              >
                Avbryt
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function DeleteStreckButton({ id, user_id }: { id: string; user_id: string }) {
  const [pending, startTransition] = useTransition();
  function refund() {
    startTransition(async () => {
      try {
        const result = await refundStreck(id, user_id);
        if (result.ok) toast.success('Strecket återbetalades.');
        else toast.error(result.message);
      } catch {
        toast.error('Kunde inte bekräfta återbetalningen. Försök igen.');
      }
    });
  }
  return (
    <button
      type="button"
      onClick={refund}
      disabled={pending}
      className="rounded-md border border-gray-300 bg-white p-2 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
    >
      <span className="sr-only">Återbetala streck</span>
      <MinusIcon className="w-5" />
    </button>
  );
}
