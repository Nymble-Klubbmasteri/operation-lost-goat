import { DateTime, Option } from 'effect';

export const EVENT_TIME_ZONE = 'Europe/Stockholm';
export const EVENT_CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
export const WORKER_CANCELLATION_HOURS = 72;

export function eventRegistrationPolicy(
  event: {
    date: Date | string | null;
    start_work_time: string | null;
    workers: readonly string[];
    reserves: readonly string[];
  },
  userId: string,
  now = Date.now(),
) {
  const { date, start_work_time, workers, reserves } = event;
  const clock = start_work_time?.trim();
  const day =
    date instanceof Date
      ? [date.getFullYear(), date.getMonth() + 1, date.getDate()]
          .map((part) => String(part).padStart(2, '0'))
          .join('-')
      : date?.slice(0, 10);
  const localStart =
    day && clock && EVENT_CLOCK.test(clock)
      ? DateTime.makeZoned(`${day}T${clock}Z`, {
          timeZone: EVENT_TIME_ZONE,
          adjustForTimeZone: true,
          disambiguation: 'later',
        })
      : Option.none();
  const startsAt = Option.getOrNull(Option.map(localStart, DateTime.toEpochMillis));
  const isWorker = workers.includes(userId);
  const isReserve = reserves.includes(userId);

  return {
    canJoin: !isWorker && !isReserve && startsAt !== null && startsAt > now,
    canCancel:
      isReserve ||
      (isWorker &&
        (reserves.some(Boolean) ||
          (startsAt !== null && startsAt - now > WORKER_CANCELLATION_HOURS * 3_600_000))),
  };
}
