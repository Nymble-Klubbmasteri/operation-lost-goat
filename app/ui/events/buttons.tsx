import {
  QueueListIcon,
  UserMinusIcon,
  UserPlusIcon,
  BookOpenIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import { AddUserToEvent, RemoveUserFromEvent } from '@/app/lib/actions';

export function SignUp({
  event_id,
  user_id,
  className,
}: {
  event_id: string;
  user_id: string | undefined;
  className?: string;
}) {
  if (!user_id) {
    return <div>User Not Found</div>;
  }

  const add = AddUserToEvent.bind(null, event_id, user_id);
  return (
    <form action={add}>
      <button
        className={`flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 ${className}`}
      >
        <UserPlusIcon className="mr-2 h-6 w-6" />
        <span>Skriv Upp Dig</span>
      </button>
    </form>
  );
}

export function Remove({
  event_id,
  user_id,
  className,
}: {
  event_id: string;
  user_id: string | undefined;
  className?: string;
}) {
  if (!user_id) {
    return <div>User Not Found</div>;
  }

  const remove = RemoveUserFromEvent.bind(null, event_id, user_id);
  return (
    <form action={remove}>
      <button
        className={`flex items-center justify-center rounded-md border border-gray-300 bg-white p-2 text-sm font-medium leading-tight text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700 ${className}`}
      >
        <UserMinusIcon className="mr-2 h-6 w-6" />
        <span>Ta bort dig</span>
      </button>
    </form>
  );
}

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
