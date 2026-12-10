import { and, asc, desc, gte, sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
import { events } from './db-schema';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';
import { CalendarDate } from './calendar-date';
import { stockholmCalendarDate } from './utils';

export type ScheduleView = 'upcoming' | 'all';

const ScheduleEvent = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  date: Schema.NullOr(CalendarDate),
  type: Schema.NullOr(Schema.Int),
  start_work_time: Schema.NullOr(Schema.String),
});
const decodeSchedule = Schema.decodeUnknownEffect(Schema.Array(ScheduleEvent));

class ScheduleReadError extends Data.TaggedError('ScheduleReadError')<{ cause: unknown }> {}

export const loadSchedule = Effect.fn('loadSchedule')(function* (
  userId: string,
  view: ScheduleView,
  now = new Date(),
) {
  noStore();
  const readError = (cause: unknown) => new ScheduleReadError({ cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb()
          .select({
            id: events.id,
            name: events.name,
            date: events.date,
            type: events.type,
            start_work_time: events.start_work_time,
          })
          .from(events)
          .where(
            and(
              sql`${userId} = ANY(${events.workers})`,
              view === 'upcoming' ? gte(events.date, stockholmCalendarDate(now)) : undefined,
            ),
          )
          .orderBy(desc(events.date), asc(events.id)),
      ),
    catch: readError,
  });

  return yield* decodeSchedule(result).pipe(Effect.mapError(readError));
});
