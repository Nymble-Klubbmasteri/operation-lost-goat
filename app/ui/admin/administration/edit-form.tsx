'use client';

import { updateSetting } from '@/app/lib/actions';
import { useState } from 'react';

export default function EditForm({ setting }: { setting: { key: string; value: string } }) {
  const [value, setValue] = useState(setting.value);
  const [status, setStatus] = useState<'väntar' | 'sparar' | 'sparat'>('väntar');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus('sparar');
    await updateSetting(setting.key, value);
    setStatus('sparat');
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-64 rounded-lg border bg-white p-4 text-gray-900 shadow-md dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
    >
      <label className="mb-2 block text-sm font-semibold capitalize">
        {setting.key.replace('_', ' ')}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mb-2 w-full rounded border border-gray-300 bg-white p-2 text-gray-900 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder:text-gray-400"
      />
      <button
        type="submit"
        className="rounded bg-blue-500 px-3 py-1 text-white hover:bg-blue-400 dark:bg-blue-600 dark:hover:bg-blue-500"
      >
        Spara
      </button>
      {status === 'sparar' && (
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Sparar...</p>
      )}
      {status === 'sparat' && (
        <p className="mt-1 text-sm text-green-600 dark:text-green-400">Sparat!</p>
      )}
    </form>
  );
}
