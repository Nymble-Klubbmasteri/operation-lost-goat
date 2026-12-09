import { sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';
import type { Item } from './definitions';

const PAGE_SIZE = 7;

const CatalogueSearch = Schema.Struct({
  query: Schema.String.pipe(Schema.catchDecoding(() => Effect.succeedSome(''))),
  page: Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)).pipe(
    Schema.catchDecoding(() => Effect.succeedSome(1)),
  ),
});
const decodeCatalogueSearch = Schema.decodeUnknownEffect(CatalogueSearch);

const IntFromPostgres = Schema.Union([
  Schema.Number,
  Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(Schema.decodeTo(Schema.NumberFromString)),
]).check(Schema.isInt());

const CataloguePage = Schema.Struct({
  current_page: IntFromPostgres.check(Schema.isGreaterThanOrEqualTo(1)),
  total_pages: IntFromPostgres.check(Schema.isGreaterThanOrEqualTo(0)),
});
const decodeCataloguePage = Schema.decodeUnknownEffect(CataloguePage);

class CatalogueReadError extends Data.TaggedError('CatalogueReadError')<{ cause: unknown }> {}

export const loadItemCatalogue = Effect.fn('loadItemCatalogue')(function* (
  search: URLSearchParams,
) {
  noStore();
  const { query, page } = yield* decodeCatalogueSearch({
    query: search.get('query'),
    page: search.get('page'),
  });
  const pattern = `%${query}%`;
  const toReadError = (cause: unknown) => new CatalogueReadError({ cause });

  // Keep the count and rows in the same PostgreSQL snapshot. Allow each scan to choose its own plan.
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb().execute<{ current_page: unknown; total_pages: unknown; item: Item | null }>(sql`
      WITH matching AS NOT MATERIALIZED (
        SELECT id, name, price, price_l2, type FROM items WHERE name ILIKE ${pattern}
      ), page_count AS (
        SELECT (COUNT(*) + ${PAGE_SIZE - 1}::integer) / ${PAGE_SIZE}::integer AS total_pages
        FROM matching
      ), bounds AS (
        SELECT total_pages, LEAST(${page}::bigint, GREATEST(1, total_pages)) AS current_page
        FROM page_count
      ), page_items AS (
        SELECT id, name, price, price_l2, type
        FROM matching
        ORDER BY name DESC, id ASC
        LIMIT ${PAGE_SIZE}
        OFFSET (SELECT (current_page - 1) * ${PAGE_SIZE}::integer FROM bounds)
      )
      SELECT bounds.current_page, bounds.total_pages, to_jsonb(page_items) AS item
      FROM bounds LEFT JOIN page_items ON TRUE
      ORDER BY page_items.name DESC, page_items.id ASC
    `),
      ),
    catch: toReadError,
  });

  const { current_page: currentPage, total_pages: totalPages } = yield* decodeCataloguePage(
    result.rows[0],
  ).pipe(Effect.mapError(toReadError));
  const items = result.rows.flatMap(({ item }) => (item ? [item] : []));
  return { currentPage, totalPages, items };
});
