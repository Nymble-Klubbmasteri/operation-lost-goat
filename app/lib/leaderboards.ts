import { sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';

const LeaderboardEntry = Schema.Struct({
  id: Schema.String,
  nickname: Schema.NullOr(Schema.String),
  role: Schema.Literals(['Marskalk', 'WraQ', 'Qnekt']),
  streckCount: Schema.String.check(Schema.isPattern(/^\d+$/)),
});
export type LeaderboardEntry = typeof LeaderboardEntry.Type;

const TotalCount = Schema.String.check(Schema.isPattern(/^-?\d+$/));
const LeaderboardData = Schema.Struct({
  allTime: Schema.Array(LeaderboardEntry),
  thisYear: Schema.Array(LeaderboardEntry),
  recent: Schema.Array(LeaderboardEntry),
  allTimeTotal: TotalCount,
  yearTotal: TotalCount,
  averagePerDay: Schema.Finite,
});
const decodeLeaderboardData = Schema.decodeUnknownEffect(LeaderboardData);

class LeaderboardReadError extends Data.TaggedError('LeaderboardReadError')<{ cause: unknown }> {}

export const loadLeaderboards = Effect.fn('loadLeaderboards')(function* (now = new Date()) {
  noStore();
  const year = now.getFullYear();
  // Compare in the ledger column's type so date-only rows keep their existing cutoff.
  const recentCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const readError = (cause: unknown) => new LeaderboardReadError({ cause });

  // Global totals include ledger entries from users outside the ranked roles.
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb().execute(sql`
      WITH counts_by_user AS (
        SELECT user_id,
          SUM(num_streck) AS all_time,
          SUM(num_streck) FILTER (
            WHERE time >= ${`${year}-01-01`}::date AND time < ${`${year + 1}-01-01`}::date
          ) AS this_year,
          SUM(num_streck) FILTER (WHERE time > ${recentCutoff}) AS recent
        FROM streck
        GROUP BY user_id
      ), totals AS (
        SELECT COALESCE(SUM(all_time), 0) AS all_time,
          COALESCE(SUM(this_year), 0) AS this_year
        FROM counts_by_user
      ), ranked_scores AS (
        SELECT score.period,
          ROW_NUMBER() OVER (PARTITION BY score.period ORDER BY score.streck_count DESC, u.id) AS position,
          jsonb_build_object(
            'id', u.id,
            'nickname', u.nickname,
            'role', u.role,
            'streckCount', score.streck_count::text
          ) AS entry
        FROM counts_by_user counts
        JOIN users u ON u.id = counts.user_id
        CROSS JOIN LATERAL (
          VALUES ('all_time', counts.all_time), ('this_year', counts.this_year), ('recent', counts.recent)
        ) score(period, streck_count)
        WHERE u.role IN ('Marskalk', 'WraQ', 'Qnekt') AND score.streck_count > 0
      ), lists AS (
        SELECT
          COALESCE(jsonb_agg(entry ORDER BY position)
            FILTER (WHERE period = 'all_time' AND position <= 10), '[]'::jsonb) AS all_time,
          COALESCE(jsonb_agg(entry ORDER BY position)
            FILTER (WHERE period = 'this_year' AND position <= 10), '[]'::jsonb) AS this_year,
          COALESCE(jsonb_agg(entry ORDER BY position)
            FILTER (WHERE period = 'recent'), '[]'::jsonb) AS recent
        FROM ranked_scores
      )
      SELECT lists.all_time AS "allTime", lists.this_year AS "thisYear", lists.recent,
        totals.all_time::text AS "allTimeTotal", totals.this_year::text AS "yearTotal",
        ROUND(totals.all_time / (CURRENT_DATE - DATE '2025-05-22' + 1), 2)::float AS "averagePerDay"
      FROM totals CROSS JOIN lists
    `),
      ),
    catch: readError,
  });

  const data = yield* decodeLeaderboardData(result.rows[0]).pipe(Effect.mapError(readError));
  return { ...data, year };
});
