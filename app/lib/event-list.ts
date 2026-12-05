import { sql } from '@vercel/postgres';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';
import type { EventsTable } from './definitions';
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
const EventCount = Schema.Struct({
  count: Schema.Union([
    Schema.Int,
    Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(Schema.decodeTo(Schema.NumberFromString)),
  ]).check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
});
const decodeCount = Schema.decodeUnknownEffect(EventCount);

class EventListReadError extends Data.TaggedError('EventListReadError')<{
  step: 'count' | 'rows';
  cause: unknown;
}> {}

// Count and rows must use the same search, date cutoff and role visibility.
const visibleEventsWhere = `
  events.name ILIKE $1
  AND events.date > $2
  AND ($3::boolean OR events.type IS DISTINCT FROM 3)
`;

const countVisibleEvents = Effect.fn('countVisibleEvents')(function* (
  filters: [string, string, boolean],
) {
  const toReadError = (cause: unknown) => new EventListReadError({ step: 'count', cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      sql.query(`SELECT COUNT(*) AS count FROM events WHERE ${visibleEventsWhere}`, filters),
    catch: toReadError,
  });
  const { count } = yield* decodeCount(result.rows[0]).pipe(Effect.mapError(toReadError));
  return count;
});

export const loadVisibleEvents = Effect.fn('loadVisibleEvents')(function* (
  search: URLSearchParams,
  role: string,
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

  const filters: [string, string, boolean] = [
    `%${query}%`,
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    canViewRestrictedEvents(role),
  ];
  const count = yield* countVisibleEvents(filters);
  const totalPages = Math.ceil(count / PAGE_SIZE);
  if (totalPages === 0) return { ...view, events: [], currentPage: 1, totalPages };

  const currentPage = Math.min(page, totalPages);
  // Only these literal identifiers and directions can enter the SQL string.
  const column = sort === 'name' ? 'events.name' : 'events.date';
  const direction = order === 'DESC' ? 'DESC' : 'ASC';
  const result = yield* Effect.tryPromise({
    try: () =>
      sql.query<EventsTable>(
        `SELECT events.id, events.name, events.date, events.type
         FROM events
         WHERE ${visibleEventsWhere}
         ORDER BY ${column} ${direction}, events.id ASC
         LIMIT $4 OFFSET $5`,
        [...filters, PAGE_SIZE, (currentPage - 1) * PAGE_SIZE],
      ),
    catch: (cause) => new EventListReadError({ step: 'rows', cause }),
  });
  return { ...view, events: result.rows, currentPage, totalPages };
});
