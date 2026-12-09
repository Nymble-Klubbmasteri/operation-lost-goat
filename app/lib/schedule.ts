import { sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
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
        getDb().execute(sql`
      SELECT id, name, events.date, type, start_work_time
      FROM events
      WHERE ${userId} = ANY(workers)
        AND (${view}::text = 'all'
          OR events.date >= ${stockholmCalendarDate(now)}::date)
      ORDER BY events.date DESC, id
    `),
      ),
    catch: readError,
  });

  return yield* decodeSchedule(result.rows).pipe(Effect.mapError(readError));
});
