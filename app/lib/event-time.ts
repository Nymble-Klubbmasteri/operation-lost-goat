import { DateTime, Option } from 'effect';
import type { EventForm } from './definitions';
import { STOCKHOLM_TIME_ZONE, eventTypeIsPaid } from './utils';

type EventWorkTime = Pick<EventForm, 'date' | 'start_work_time'>;

export function eventWorkStartDateTime(event: EventWorkTime): Date | null {
  const { date, start_work_time: time } = event;
  if (!date || !time) return null;

  // Interpret the event's wall-clock time in Stockholm, independent of the server's timezone.
  const start = DateTime.makeZoned(date + 'T' + time.trim() + 'Z', {
    timeZone: STOCKHOLM_TIME_ZONE,
    adjustForTimeZone: true,
  });
  return Option.getOrNull(Option.map(start, DateTime.toDateUtc));
}

export function eventIsReportable(
  event: EventWorkTime & Pick<EventForm, 'type'>,
  now = new Date(),
): boolean {
  const start = eventWorkStartDateTime(event);
  return start !== null && eventTypeIsPaid(event.type) && start <= now;
}

export function canReportEvent(event: EventForm, userId: string): boolean {
  return eventIsReportable(event) && (event.workers ?? []).includes(userId);
}
