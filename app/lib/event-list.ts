import { sql } from 'drizzle-orm';
import { CalendarDate } from './calendar-date';
import { stockholmCalendarDate } from './utils';
import { getDb, runQuery } from './db';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';
import { canViewRestrictedEvents } from './event-visibility';

const PAGE_SIZE = 7;

const EventSearch = Schema.Struct({
  query: Schema.String.pipe(Schema.catchDecoding(() => Effect.succeedSome(''))),
  page: Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)).pipe(
    Schema.catchDecoding(() => Effect.succeedSome(1)),
  ),
  sort: Schema.Literals(['name', 'date']).pipe(
    Schema.catchDecoding(() => Effect.succeedSome('date')),
  ),
  order: Schema.Literals(['ASC', 'DESC']).pipe(
    Schema.catchDecoding(() => Effect.succeedSome('ASC')),
  ),
});
const decodeEventSearch = Schema.decodeUnknownEffect(EventSearch);

// PostgreSQL returns COUNT(*) as an int8 string. Some drivers decode it to a number.
const PageNumber = Schema.Union([
  Schema.Int,
  Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(Schema.decodeTo(Schema.NumberFromString)),
]).check(Schema.isInt());
const EventPage = Schema.Struct({
  current_page: PageNumber.check(Schema.isGreaterThanOrEqualTo(1)),
  total_pages: PageNumber.check(Schema.isGreaterThanOrEqualTo(0)),
});
const decodeEventPage = Schema.decodeUnknownEffect(EventPage);

const VisibleEvent = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  date: CalendarDate,
  type: Schema.NullOr(Schema.Int),
});
export type VisibleEvent = typeof VisibleEvent.Type;
const decodeVisibleEvents = Schema.decodeUnknownEffect(Schema.Array(VisibleEvent));

class EventListReadError extends Data.TaggedError('EventListReadError')<{ cause: unknown }> {}

export const loadVisibleEvents = Effect.fn('loadVisibleEvents')(function* (
  search: URLSearchParams,
  role: string,
  now = new Date(),
) {
  noStore();
  const { query, page, sort, order } = yield* decodeEventSearch({
    query: search.get('query'),
    page: search.get('page'),
    sort: search.get('sort'),
    order: search.get('order'),
  });
  const view = { query, sort, order };
  if (!role) return { ...view, events: [], currentPage: 1, totalPages: 0 };

  const today = stockholmCalendarDate(now);
  const column = sql.identifier(sort === 'name' ? 'name' : 'date');
  const direction = order === 'DESC' ? sql`DESC` : sql`ASC`;
  const pattern = `%${query}%`;
  const canViewRestricted = canViewRestrictedEvents(role);
  const readError = (cause: unknown) => new EventListReadError({ cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb().execute(sql`
      WITH matching AS NOT MATERIALIZED (
        SELECT id, name, date, type FROM events
        WHERE name ILIKE ${pattern} AND date >= ${today}::date
          AND (${canViewRestricted}::boolean OR type IS DISTINCT FROM 3)
      ), page_count AS (
        SELECT (COUNT(*) + ${PAGE_SIZE}::integer - 1) / ${PAGE_SIZE}::integer AS total_pages
        FROM matching
      ), bounds AS (
        SELECT total_pages, LEAST(${page}::bigint, GREATEST(1, total_pages)) AS current_page
        FROM page_count
      ), page_events AS (
        SELECT id, name, date, type FROM matching ORDER BY ${column} ${direction}, id ASC
        LIMIT ${PAGE_SIZE} OFFSET (SELECT (current_page - 1) * ${PAGE_SIZE}::integer FROM bounds)
      )
      SELECT bounds.current_page, bounds.total_pages, page_events.*
      FROM bounds LEFT JOIN page_events ON TRUE
      ORDER BY page_events.${column} ${direction}, page_events.id ASC
    `),
      ),
    catch: readError,
  });

  const { current_page: currentPage, total_pages: totalPages } = yield* decodeEventPage(
    result.rows[0],
  ).pipe(Effect.mapError(readError));
  const events =
    totalPages === 0
      ? []
      : yield* decodeVisibleEvents(result.rows).pipe(Effect.mapError(readError));
  return { ...view, events, currentPage, totalPages };
});
