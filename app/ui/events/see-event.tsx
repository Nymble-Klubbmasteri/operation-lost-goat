import Link from 'next/link';
import { Effect, Result } from 'effect';
import { EventForm } from '@/app/lib/definitions';
import {
  UsersIcon,
  CalendarIcon,
  ClockIcon,
  HomeIcon,
  CurrencyDollarIcon,
} from '@heroicons/react/24/outline';
import { fetchPicklist } from '@/app/lib/data';
import { loadEventRoster } from '@/app/lib/event-roster';
import { Remove, ReportOnEventText, SignUp } from './buttons';
import { formatCalendarDate, eventTypeToString } from '@/app/lib/utils';
import { eventIsReportable, eventWorkStartDateTime } from '@/app/lib/event-time';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import Table from '../picklist/table';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

export default async function SeeEvent({ event, user_id }: { event: EventForm; user_id: string }) {
  const event_id = event.id;
  const workerIds = event.workers ?? [];
  const reserveIds = event.reserves ?? [];
  const [roster, picklist] = await Promise.all([
    Effect.runPromise(loadEventRoster(workerIds, reserveIds).pipe(Effect.result)),
    fetchPicklist(event_id),
  ]);
  if (Result.isFailure(roster)) reportUnexpectedError(roster.failure);
  const { workers, reserves } = Result.isSuccess(roster)
    ? roster.success
    : { workers: [], reserves: [] };
  const isWorker = workerIds.includes(user_id);
  const isReserve = reserveIds.includes(user_id);

  const current_date_time = new Date();
  const event_work_start_date_time = eventWorkStartDateTime(event);
  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Event', href: '/dashboard/events' },
          { label: event.name, href: `/dashboard/events/${event_id}/see`, active: true },
        ]}
      />
      <div className="rounded-md bg-surface-light p-6 text-text-light dark:bg-surface-dark dark:text-text-dark">
        {/* Event Name */}
        <h1 className="text-xl font-bold">{event.name}</h1>
        <p className="text-sm text-text-light dark:text-text-dark">{event.notes}</p>

        {/* Event Date */}
        <div className="mt-4 flex items-center">
          <CalendarIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
          <p>{formatCalendarDate(event.date)}</p>
        </div>

        {/* Lokaler */}
        <div className="mt-2 flex items-center">
          <HomeIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
          <p>Lokaler: {event.locations}</p>
        </div>

        {/* Lön */}
        {event.type == 3 && event.payment != 0 && (
          <div className="mt-2 flex items-center">
            <CurrencyDollarIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
            <p>Lön: {event.payment} kr/t</p>
          </div>
        )}

        {/* Event Time */}
        <div className="mt-4 flex items-center">
          <ClockIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
          <p>
            Jobbtider: {event.start_work_time} - {event.end_work_time}
          </p>
        </div>
        <div className="mt-2 flex items-center">
          <ClockIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
          <p>
            Eventtider: {event.start_event_time} - {event.end_event_time}
          </p>
        </div>

        {/* Number of Workers */}
        <div className="mt-4 flex items-center">
          <UsersIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
          <p>
            {workerIds.length}/{event.sought_workers} uppskrivna
          </p>
        </div>

        {/* Event type */}
        <div className="mb-4">
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <p>Typ av event: {eventTypeToString(event.type)}</p>
            </div>
          </div>
        </div>

        {/* Signed up */}
        {workers.length !== 0 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center">
              <UsersIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
              <span>Uppskrivna</span>
            </div>
            <div className="flex flex-col gap-1">
              {workers.map((row, idx) => (
                <div key={idx}>
                  {row.name} | {row.nickname}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reserves */}
        {reserves.length !== 0 && (
          <div className="mt-4">
            <div className="mb-2 flex items-center">
              <UsersIcon className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
              <span>Reserver</span>
            </div>
            <div className="flex flex-col gap-1">
              {reserves.map((row, idx) => (
                <div key={idx}>
                  {row.name} | {row.nickname}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sign Up / Remove Button */}
        <div className="mt-2">
          <div className="flex justify-end gap-4 [&>*]:rounded-lg [&>*]:px-6 [&>*]:py-3 [&>*]:text-lg">
            {event_work_start_date_time &&
              event_work_start_date_time > current_date_time &&
              !isWorker &&
              !isReserve && (
                <SignUp event_id={event_id} user_id={user_id} className="h-12 w-40 text-lg" />
              )}

            {/* Reserves can always remove themselves, workers can if the event is more than three days away or there are reserves */}
            {isReserve ||
              (isWorker &&
                ((event_work_start_date_time &&
                  event_work_start_date_time.getTime() - current_date_time.getTime() >
                    3 * 24 * 60 * 60 * 1000) ||
                  reserveIds.length != 0) && (
                  <Remove event_id={event_id} user_id={user_id} className="h-12 w-40 text-lg" />
                ))}

            {eventIsReportable(event) && isWorker && (
              <ReportOnEventText event_id={event_id} user_id={user_id} />
            )}
          </div>
        </div>

        {/* Back to Events */}
        <div className="mt-2">
          <Link
            href="/dashboard/events"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Tillbaka till evenemang
          </Link>
        </div>
      </div>
      {picklist.length != 0 && (
        <div className="mt-2 rounded-md bg-surface-light p-6 text-text-light dark:bg-surface-dark dark:text-text-dark">
          <h1 className="text-xl font-bold">Plocklista</h1>
          <Table items={picklist} />
        </div>
      )}
    </main>
  );
}
