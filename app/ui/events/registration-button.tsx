'use client';

import { UserMinusIcon, UserPlusIcon } from '@heroicons/react/24/outline';
import { useTransition } from 'react';
import toast from 'react-hot-toast';
import { joinEvent, leaveEvent } from '@/app/lib/event-registration-actions';

export default function RegistrationButton({
  eventId,
  cancel = false,
}: {
  eventId: string;
  cancel?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const Icon = cancel ? UserMinusIcon : UserPlusIcon;
  const message = cancel
    ? 'Det gick inte att ta bort din anmälan.'
    : 'Det gick inte att anmäla dig.';

  function submit() {
    startTransition(async () => {
      try {
        const updated = await (cancel ? leaveEvent(eventId) : joinEvent(eventId));
        if (!updated) toast.error(message);
      } catch {
        toast.error(message);
      }
    });
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={submit}
      className="flex h-12 items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
    >
      <Icon className="mr-2 h-6 w-6" />
      {pending ? 'Sparar…' : cancel ? 'Ta bort dig' : 'Skriv Upp Dig'}
    </button>
  );
}
