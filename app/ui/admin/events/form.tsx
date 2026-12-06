'use client';

import { EventForm, UserField } from '@/app/lib/definitions';
import {
  ClockIcon,
  UserCircleIcon,
  CalendarIcon,
  DocumentTextIcon,
  NewspaperIcon,
  UsersIcon,
  AdjustmentsVerticalIcon,
  HomeIcon,
  CurrencyDollarIcon,
} from '@heroicons/react/24/outline';
import Link from 'next/link';
import { Button } from '@/app/ui/button';
import { createEvent, updateEvent } from '@/app/lib/actions';
import { startTransition, useActionState, useState, useTransition, type FormEvent } from 'react';
import { removeEventMember } from '@/app/lib/event-registration-actions';
import toast from 'react-hot-toast';
import {
  formatDateToLocal,
  eventTypeToString,
  eventTypeIsPaid,
  event_types,
} from '@/app/lib/utils';

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-red-700 dark:text-red-300">
      {message}
    </p>
  );
}

export default function Form({ event, users }: { event: EventForm | null; users: UserField[] }) {
  const initialState = { message: '', errors: {} };
  const createOrUpdateEvent = event ? updateEvent.bind(null, event.id) : createEvent;
  const [state, dispatch, pending] = useActionState(createOrUpdateEvent, initialState);
  const [type, setType] = useState(event ? event.type : null);
  const [removing, startRemoving] = useTransition();
  const usersById = new Map(users.map((user) => [user.id, user]));

  function remove(userId: string) {
    if (!event) return;
    startRemoving(async () => {
      try {
        if (await removeEventMember(event.id, userId)) return;
      } catch {
        // A refresh can show whether a request with an uncertain result succeeded.
      }
      toast.error('Kunde inte ta bort anmälan.');
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => dispatch(formData));
  }

  return (
    <form action={dispatch} onSubmit={submit} aria-busy={pending}>
      <fieldset
        disabled={pending}
        className="min-w-0 rounded-md bg-surface-light p-4 md:p-6 dark:bg-surface-dark"
      >
        {/* Event Name */}
        <div className="mb-4">
          <label htmlFor="name" className="mb-2 block text-sm font-medium">
            Eventnamn
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <input
                id="name"
                name="name"
                type="text"
                placeholder="Ange eventnamn..."
                defaultValue={event ? event.name : ''}
                className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.name)}
                aria-describedby="name-error"
                required
              />
              <FieldError id="name-error" message={state.errors?.name} />
              <NewspaperIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            </div>
          </div>
        </div>

        {/* Work Time */}
        <div className="mb-4">
          <label htmlFor="work_time" className="mb-2 block text-sm font-medium">
            Arbetstider:
          </label>
          <div className="flex-cols flex">
            <div className="relative">
              <input
                id="start_work_time"
                name="start_work_time"
                type="time"
                defaultValue={event ? event.start_work_time : ''}
                className="rounded-md border border-gray-200 bg-white py-2 pl-10 pr-2 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.start_work_time)}
                aria-describedby="start_work_time-error"
                required
              />
              <FieldError id="start_work_time-error" message={state.errors?.start_work_time} />
              <ClockIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            </div>
            <p className="flex items-center justify-center px-2 font-bold">-</p>
            <div className="relative">
              <input
                id="end_work_time"
                name="end_work_time"
                type="time"
                defaultValue={event ? event.end_work_time : ''}
                className="w-35 rounded-md border border-gray-200 bg-white py-2 pl-10 pr-2 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.end_work_time)}
                aria-describedby="end_work_time-error"
                required
              />
              <FieldError id="end_work_time-error" message={state.errors?.end_work_time} />
              <ClockIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            </div>
          </div>
        </div>

        {/* Event Time */}
        <div className="mb-4">
          <label htmlFor="event_time" className="mb-2 block text-sm font-medium">
            Eventtider:
          </label>
          <div className="flex-cols flex">
            <div className="relative">
              <input
                id="start_event_time"
                name="start_event_time"
                type="time"
                defaultValue={event ? event.start_event_time : ''}
                className="rounded-md border border-gray-200 bg-white py-2 pl-10 pr-2 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.start_event_time)}
                aria-describedby="start_event_time-error"
                required
              />
              <FieldError id="start_event_time-error" message={state.errors?.start_event_time} />
              <ClockIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            </div>
            <p className="flex items-center justify-center px-2 font-bold">-</p>
            <div className="relative">
              <input
                id="end_event_time"
                name="end_event_time"
                type="time"
                defaultValue={event ? event.end_event_time : ''}
                className="w-35 rounded-md border border-gray-200 bg-white py-2 pl-10 pr-2 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.end_event_time)}
                aria-describedby="end_event_time-error"
                required
              />
              <FieldError id="end_event_time-error" message={state.errors?.end_event_time} />
              <ClockIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            </div>
          </div>
        </div>

        {/* Sought Workers */}
        <div className="mb-4">
          <label htmlFor="sought_workers" className="mb-2 block text-sm font-medium">
            Antal Arbetare
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <input
                id="sought_workers"
                name="sought_workers"
                type="number"
                step="1"
                defaultValue={event ? event.sought_workers : ''}
                placeholder="Ange antal arbetare..."
                className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.sought_workers)}
                aria-describedby="sought_workers-error"
                required
              />
              <FieldError id="sought_workers-error" message={state.errors?.sought_workers} />
              <UsersIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            </div>
          </div>
        </div>

        {/* Workers */}
        {event?.workers?.length ? (
          <div className="mb-4">
            <label className="mb-2 block text-sm font-medium">Uppskrivna</label>
            <ul className="space-y-2">
              {event.workers.map((workerId) => {
                const user = usersById.get(workerId);
                return (
                  user && (
                    <li
                      key={user.id}
                      className="flex items-center justify-between rounded border border-gray-200 bg-white px-3 py-1 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                    >
                      <span>{user.name}</span>
                      <Button type="button" disabled={removing} onClick={() => remove(user.id)}>
                        Ta bort
                      </Button>
                    </li>
                  )
                );
              })}
            </ul>
          </div>
        ) : null}

        {/* Reserves */}
        {event?.reserves?.length ? (
          <div className="mb-4">
            <label className="mb-2 block text-sm font-medium">Reserver</label>
            <ul className="space-y-2">
              {event.reserves.map((workerId) => {
                const user = usersById.get(workerId);
                return (
                  user && (
                    <li
                      key={user.id}
                      className="flex items-center justify-between rounded border border-gray-200 bg-white px-3 py-1 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                    >
                      <span>{user.name}</span>
                      <Button type="button" disabled={removing} onClick={() => remove(user.id)}>
                        Ta bort
                      </Button>
                    </li>
                  )
                );
              })}
            </ul>
          </div>
        ) : null}

        {/* Event Locations */}
        <div className="mb-4">
          <label htmlFor="locations" className="mb-2 block text-sm font-medium">
            Lokaler
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <input
                id="locations"
                name="locations"
                type="text"
                placeholder="Ange lokaler..."
                defaultValue={event ? event.locations : ''}
                className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                aria-invalid={Boolean(state.errors?.locations)}
                aria-describedby="locations-error"
                required
              />
              <FieldError id="locations-error" message={state.errors?.locations} />
              <HomeIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            </div>
          </div>
        </div>

        {/* Responsible User */}
        <div className="mb-4">
          <label htmlFor="responsible" className="mb-2 block text-sm font-medium">
            Ansvarig
          </label>
          <div className="relative">
            <select
              id="responsible"
              name="responsible"
              className="peer block w-full cursor-pointer rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
              defaultValue={event ? event.responsible : ''}
              aria-invalid={Boolean(state.errors?.responsible)}
              aria-describedby="responsible-error"
              required
            >
              <option value="" disabled>
                Välj en användare
              </option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
            <FieldError id="responsible-error" message={state.errors?.responsible} />
            <UserCircleIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
          </div>
        </div>

        {/* Event type */}
        <div className="mb-4">
          <label htmlFor="type" className="mb-2 block text-sm font-medium">
            Typ av event
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <select
                id="type"
                name="type"
                className="peer block w-full cursor-pointer rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                defaultValue={event?.type ?? ''}
                onChange={(e) => setType(parseInt(e.target.value))}
                aria-invalid={Boolean(state.errors?.type)}
                aria-describedby="type-error"
                required
              >
                <option value="" disabled>
                  Välj typ av event
                </option>
                {event_types.map((type) => (
                  <option key={type} value={type}>
                    {eventTypeToString(type)}
                  </option>
                ))}
              </select>
              <FieldError id="type-error" message={state.errors?.type} />
              <AdjustmentsVerticalIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            </div>
          </div>
        </div>

        {/* Payement */}
        {type != null && eventTypeIsPaid(type) && (
          <div className="mb-4">
            <label htmlFor="payment" className="mb-2 block text-sm font-medium">
              Lön (kr/t)
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="payment"
                  name="payment"
                  type="number"
                  step="1"
                  defaultValue={event ? event.payment : ''}
                  placeholder="Ange lön i kr/t..."
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                  aria-invalid={Boolean(state.errors?.payment)}
                  aria-describedby="payment-error"
                  required
                />
                <FieldError id="payment-error" message={state.errors?.payment} />
                <CurrencyDollarIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
              </div>
            </div>
          </div>
        )}
        {(type == null || !eventTypeIsPaid(type)) && (
          <input hidden id="payment" name="payment" type="number" step="1" value={0} />
        )}

        {/* Event Date */}
        <div className="mb-4">
          <label htmlFor="date" className="mb-2 block text-sm font-medium">
            Datum
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <input
                id="date"
                name="date"
                aria-invalid={Boolean(state.errors?.date)}
                aria-describedby="date-error"
                type="date"
                defaultValue={event?.date ? formatDateToLocal(event.date) : ''}
                className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                required
              />
              <FieldError id="date-error" message={state.errors?.date} />
              <CalendarIcon className="pointer-events-none absolute left-3 top-5 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            </div>
          </div>
        </div>

        {/* Event Notes */}
        <div className="mb-4">
          <label htmlFor="notes" className="mb-2 block text-sm font-medium">
            Anteckningar
          </label>
          <div className="relative">
            <DocumentTextIcon className="pointer-events-none absolute left-3 top-4 h-[18px] w-[18px] text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
            <textarea
              id="notes"
              name="notes"
              aria-invalid={Boolean(state.errors?.notes)}
              aria-describedby="notes-error"
              defaultValue={event ? event.notes : ''}
              placeholder="Ange eventdetaljer..."
              rows={4}
              className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 pr-3 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
            />
            <FieldError id="notes-error" message={state.errors?.notes} />
          </div>
        </div>
      </fieldset>
      {!pending && state.message && (
        <p role="alert" className="mt-4 rounded-md bg-red-100 p-3 text-sm text-red-800">
          {state.message}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-4">
        <Link
          href="/dashboard/admin/events"
          className="flex h-10 items-center rounded-lg bg-surface-light px-4 text-sm font-medium text-text-light transition-colors hover:bg-gray-200 dark:bg-surface-dark dark:text-text-dark dark:hover:bg-gray-700"
        >
          Avbryt
        </Link>
        <Button type="submit" disabled={pending} className="disabled:opacity-50">
          {pending ? 'Sparar…' : event ? 'Spara ändringar' : 'Skapa Event'}
        </Button>
      </div>
    </form>
  );
}
