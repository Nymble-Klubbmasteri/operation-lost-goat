'use client';

import { useState } from 'react';
import { formatDateToLocal } from '@/app/lib/utils';

export default function Form() {
  const today = new Date(Date.now());

  const [date_from, setDateFrom] = useState(today.toDateString());
  const [date_to, setDateTo] = useState(today.toDateString());
  const [status, setStatus] = useState<'väntar' | 'exporterar' | 'exporterat'>('väntar');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('exporterar');
    fetch(`/api/admin/export?date_from=${date_from}&date_to=${date_to}`)
      .then((response) => response.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute(
          'download',
          `${formatDateToLocal(date_from)}_${formatDateToLocal(date_to)}.json`,
        );
        link.click();
        URL.revokeObjectURL(url);
      });
    setStatus('exporterat');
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
          value={formatDateToLocal(date_from)}
          onChange={(e) => setDateFrom(e.target.value)}
          className="m-2 w-full rounded border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
          required
        />
        <p className="flex items-center justify-center px-2 font-bold">-</p>
        <input
          type="date"
          value={formatDateToLocal(date_to)}
          onChange={(e) => setDateTo(e.target.value)}
          className="m-2 w-full rounded border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
          required
        />
      </div>
      <button
        type="submit"
        className="m-2 rounded bg-blue-500 px-3 py-1 text-white hover:bg-blue-400 dark:bg-blue-600 dark:hover:bg-blue-500"
      >
        Exportera
      </button>
      {status === 'exporterar' && (
        <p className="ml-2 mt-1 text-sm text-gray-500 dark:text-gray-400">Exporterar...</p>
      )}
      {status === 'exporterat' && (
        <p className="ml-2 mt-1 text-sm text-green-600 dark:text-green-400">Exporterat!</p>
      )}
    </form>
  );
}
