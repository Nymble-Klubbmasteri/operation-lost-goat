'use client';

import { resetStrecklistaPermanent } from '@/app/lib/actions';
import { useState } from 'react';

export default function ResetButton() {
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<'idle' | 'processing' | 'done'>('idle');

  async function handleReset() {
    setStatus('processing');
    await resetStrecklistaPermanent();
    setStatus('done');
  }

  if (status === 'done') {
    return <p className="mt-2 text-green-600">Strecklistan har återställts!</p>;
  }

  return (
    <div className="mt-4 w-64 rounded-lg border bg-white p-4 text-center shadow-md">
      <p className="mb-2 font-semibold text-red-600">⚠️ Nollställ Strecklista</p>
      {!confirming ? (
        <button
          onClick={() => setConfirming(true)}
          className="rounded bg-red-600 px-4 py-2 text-white hover:bg-red-700"
        >
          Nollställ
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-gray-700">
            Är du säker? Du kommer att permanent ta bort alla streck! Du kommer också att nolla
            allas saldo
          </p>
          <div className="flex justify-center gap-2">
            <button
              onClick={handleReset}
              className="rounded bg-red-600 px-3 py-1 text-white hover:bg-red-700"
            >
              Ja, nollställ
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded bg-gray-300 px-3 py-1 text-black hover:bg-gray-400"
            >
              Avbryt
            </button>
          </div>
        </div>
      )}
      {status === 'processing' && <p className="mt-1 text-sm text-gray-500">Bearbetar...</p>}
    </div>
  );
}
