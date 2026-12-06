import { QueueListIcon, BookOpenIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';

export function GoToEvent({ id }: { id: string }) {
  return (
    <Link
      href={`/dashboard/events/${id}/see`}
      className="flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
    >
      <QueueListIcon className="h-6 w-6" />
    </Link>
  );
}

export function ReportOnEvent({ event_id, user_id }: { event_id: string; user_id: string }) {
  return (
    <Link
      href={`/dashboard/events/${event_id}/report/${user_id}`}
      className="flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
    >
      <BookOpenIcon className="h-6 w-6" />
    </Link>
  );
}

export function ReportOnEventText({ event_id, user_id }: { event_id: string; user_id: string }) {
  return (
    <Link
      href={`/dashboard/events/${event_id}/report/${user_id}`}
      className="flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
    >
      <BookOpenIcon className="mr-2 h-6 w-6" />
      <span>Rapportera</span>
    </Link>
  );
}
