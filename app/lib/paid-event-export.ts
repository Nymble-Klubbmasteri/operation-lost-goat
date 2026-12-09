import { sql } from 'drizzle-orm';
import { CalendarDate } from './calendar-date';
import { getDb, runQuery } from './db';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';

const OptionalText = Schema.NullOr(Schema.String);
const Worker = Schema.Struct({
  name: Schema.String,
  time_report: Schema.NullOr(Schema.Struct({ start_time: OptionalText, end_time: OptionalText })),
});
const ExportedEvent = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  date: CalendarDate,
  type: Schema.Literals([3, 4]),
  workers: Schema.Array(Schema.NullOr(Worker)),
  start_work_time: OptionalText,
  end_work_time: OptionalText,
  payment: Schema.Int,
});
const decodeExportedEvents = Schema.decodeUnknownEffect(Schema.Array(ExportedEvent));

class PaidEventsReadError extends Data.TaggedError('PaidEventsReadError')<{ cause: unknown }> {}

export const loadPaidEventExport = Effect.fn('loadPaidEventExport')(function* (
  from: CalendarDate,
  to: CalendarDate,
) {
  noStore();
  const readError = (cause: unknown) => new PaidEventsReadError({ cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb().execute(sql`
      WITH paid_events AS (
        SELECT id, name, date, type, workers, start_work_time, end_work_time, payment
        FROM events
        WHERE type IN (3, 4) AND date BETWEEN ${from}::date AND ${to}::date
      ), assigned_workers AS (
        SELECT e.id AS event_id, u.id AS user_id, u.name, assignment.position
        FROM paid_events e
        CROSS JOIN LATERAL unnest(e.workers) WITH ORDINALITY AS assignment(user_id, position)
        LEFT JOIN users u ON u.id = assignment.user_id
      ), reports AS (
        SELECT DISTINCT ON (r.event_id, r.user_id) r.event_id, r.user_id,
          json_build_object('start_time', r.start_time, 'end_time', r.end_time) AS time_report
        FROM time_reports r
        WHERE EXISTS (
          SELECT 1 FROM assigned_workers a
          WHERE a.event_id = r.event_id AND a.user_id = r.user_id
        )
        ORDER BY r.event_id, r.user_id, r.start_time, r.end_time
      ), rosters AS (
        SELECT a.event_id,
          json_agg(
            CASE WHEN a.user_id IS NOT NULL
              THEN json_build_object('name', a.name, 'time_report', r.time_report)
            END ORDER BY a.position
          ) AS workers
        FROM assigned_workers a
        LEFT JOIN reports r ON r.event_id = a.event_id AND r.user_id = a.user_id
        GROUP BY a.event_id
      )
      SELECT e.id, e.name, e.date, e.type, COALESCE(rosters.workers, '[]'::json) AS workers,
        e.start_work_time, e.end_work_time, e.payment
      FROM paid_events e
      LEFT JOIN rosters ON rosters.event_id = e.id
      ORDER BY e.date, e.id
    `),
      ),
    catch: readError,
  });

  return yield* decodeExportedEvents(result.rows).pipe(Effect.mapError(readError));
});
