'use client';

import { useState } from 'react';
import { formatDateToLocal } from '@/app/lib/utils';

export default function Form() {
  const [dateFrom, setDateFrom] = useState(() => formatDateToLocal(new Date().toISOString()));
  const [dateTo, setDateTo] = useState(dateFrom);
  const [status, setStatus] = useState<'väntar' | 'exporterar' | 'exporterat' | 'ogiltigt' | 'fel'>(
    'väntar',
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('exporterar');
    const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    try {
      const response = await fetch(`/api/admin/export?${query}`);
      if (!response.ok) {
        setStatus(response.status === 400 ? 'ogiltigt' : 'fel');
        return;
      }

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${dateFrom}_${dateTo}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setStatus('exporterat');
    } catch {
      setStatus('fel');
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-auto rounded-lg border bg-white p-4 text-gray-900 shadow-md dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
    >
      <label className="text-md mb-2 block font-semibold capitalize">Betalda Event</label>
      <div className="flex-cols flex">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="m-2 w-full rounded border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
          required
        />
        <p className="flex items-center justify-center px-2 font-bold">-</p>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="m-2 w-full rounded border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
          required
        />
      </div>
      <button
        type="submit"
        disabled={status === 'exporterar'}
        className="m-2 rounded bg-blue-500 px-3 py-1 text-white hover:bg-blue-400 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
      >
        Exportera
      </button>
      {status === 'exporterar' && (
        <p className="ml-2 mt-1 text-sm text-gray-500 dark:text-gray-400">Exporterar...</p>
      )}
      {status === 'exporterat' && (
        <p className="ml-2 mt-1 text-sm text-green-600 dark:text-green-400">Exporterat!</p>
      )}
      {(status === 'ogiltigt' || status === 'fel') && (
        <p role="alert" className="ml-2 mt-1 text-sm text-red-600 dark:text-red-400">
          {status === 'ogiltigt'
            ? 'Ange ett giltigt datumintervall.'
            : 'Exporten misslyckades. Försök igen.'}
        </p>
      )}
    </form>
  );
}
