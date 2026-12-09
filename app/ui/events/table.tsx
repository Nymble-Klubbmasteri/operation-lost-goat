import { formatCalendarDate } from '@/app/lib/utils';
import { GoToEvent } from './buttons';
import Link from 'next/link';
import type { VisibleEvent } from '@/app/lib/event-list';
import { ChevronUpIcon, ChevronDownIcon } from '@heroicons/react/24/solid';

export default function EventsTablePage({
  events,
  session,
  query,
  sort,
  order,
}: {
  events: readonly VisibleEvent[];
  session: any;
  query: string;
  sort: 'name' | 'date';
  order: 'DESC' | 'ASC';
}) {
  if (!session?.user?.id) {
    console.log('Events Table User not found');
    return null;
  }
  if (!session?.user?.role) {
    console.log('Events Table User Role not found');
    return null;
  }

  if (events.length === 0) {
    return (
      <output className="mt-6 block rounded-lg bg-surface-light p-6 text-center text-gray-600 dark:bg-surface-dark dark:text-gray-300">
        Inga event hittades.
      </output>
    );
  }

  const createSortURL = (column: 'name' | 'date') => {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    params.set('sort', column);
    params.set('order', sort === column && order === 'ASC' ? 'DESC' : 'ASC');
    return `?${params.toString()}`;
  };

  return (
    <div className="mt-6 flow-root">
      <div className="inline-block min-w-full align-middle">
        <div className="rounded-lg bg-surface-light p-2 md:pt-0 dark:bg-surface-dark">
          <div className="md:hidden">
            {events?.map((event) => (
              <div key={event.id} className="mb-2 w-full rounded-md bg-white p-4 dark:bg-gray-800">
                <div className="flex items-center justify-between border-b pb-4">
                  <div className="mb-2 flex items-center">
                    <p>{event.name}</p>
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {formatCalendarDate(event.date)}
                  </p>
                </div>
                <div className="flex w-full items-center justify-between pt-4">
                  <div className="flex justify-end gap-2">
                    <GoToEvent id={event.id} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <table className="hidden min-w-full text-gray-900 md:table dark:text-gray-100">
            <thead className="rounded-lg text-left text-sm font-normal">
              <tr>
                <th scope="col" className="px-4 py-5 font-medium sm:pl-6">
                  <Link href={createSortURL('name')}>
                    <span className="inline-flex items-center gap-1">
                      Event
                      {sort === 'name' &&
                        (order === 'ASC' ? (
                          <ChevronUpIcon className="inline h-4 w-4" />
                        ) : (
                          <ChevronDownIcon className="inline h-4 w-4" />
                        ))}
                    </span>
                  </Link>
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  <Link href={createSortURL('date')}>
                    <span className="inline-flex items-center gap-1">
                      Datum
                      {sort === 'date' &&
                        (order === 'ASC' ? (
                          <ChevronUpIcon className="inline h-4 w-4" />
                        ) : (
                          <ChevronDownIcon className="inline h-4 w-4" />
                        ))}
                    </span>
                  </Link>
                </th>
                <th scope="col" className="relative py-3 pl-6 pr-3">
                  <span className="sr-only">Se evenemang</span>
                </th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-800">
              {events?.map((event) => (
                <tr
                  key={event.id}
                  className={`w-full border-b py-3 text-sm ${
                    event.type === 3
                      ? 'bg-green-100 dark:bg-green-900'
                      : event.type === 2
                        ? 'bg-blue-100 dark:bg-blue-900'
                        : event.type === 0
                          ? 'bg-gray-100 dark:bg-gray-800'
                          : 'bg-white dark:bg-gray-800'
                  } [&:first-child>td:first-child]:rounded-tl-lg [&:first-child>td:last-child]:rounded-tr-lg [&:last-child>td:first-child]:rounded-bl-lg [&:last-child>td:last-child]:rounded-br-lg`}
                >
                  <td className="whitespace-nowrap py-3 pl-6 pr-3">
                    <div className="flex items-center gap-3">
                      <p>{event.name}</p>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{formatCalendarDate(event.date)}</td>
                  <td className="whitespace-nowrap py-3 pl-6 pr-3">
                    <div className="flex justify-end gap-3">
                      <GoToEvent id={event.id} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
