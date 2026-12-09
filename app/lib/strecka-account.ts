import { sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';

const OptionalText = Schema.NullOr(Schema.String);
const StreckaAccount = Schema.Struct({
  balance: Schema.NullOr(Schema.Int),
  streckCount: Schema.NullOr(Schema.String.check(Schema.isPattern(/^-?\d+$/))),
  swishNumber: OptionalText,
  showSkold: Schema.Boolean,
  skoldCode: OptionalText,
  showFlipper: Schema.Boolean,
  flipperCode: OptionalText,
});
const decodeStreckaAccount = Schema.decodeUnknownEffect(StreckaAccount);

class StreckaAccountReadError extends Data.TaggedError('StreckaAccountReadError')<{
  cause: unknown;
}> {}

export const loadStreckaAccount = Effect.fn('loadStreckaAccount')(function* (id: string) {
  noStore();
  const readError = (cause: unknown) => new StreckaAccountReadError({ cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb().execute(sql`
      WITH account AS (
        SELECT id, balance,
          role IN ('Marskalk', 'WraQ', 'Qnekt') AS show_balance,
          role IN ('Marskalk', 'WraQ', 'Killing') AS show_skold,
          role IN ('Marskalk', 'WraQ') AS show_flipper
        FROM users
        WHERE id = ${id} AND role IN ('Marskalk', 'WraQ', 'Qnekt', 'Killing')
      )
      SELECT
        CASE WHEN account.show_balance THEN account.balance END AS balance,
        CASE WHEN account.show_balance THEN (
          SELECT COALESCE(SUM(num_streck), 0)::text FROM streck WHERE user_id = account.id
        ) END AS "streckCount",
        visible_settings.swish_number AS "swishNumber",
        account.show_skold AS "showSkold",
        visible_settings.skold_code AS "skoldCode",
        account.show_flipper AS "showFlipper",
        visible_settings.flipper_code AS "flipperCode"
      FROM account
      CROSS JOIN LATERAL (
        SELECT
          MAX(value) FILTER (WHERE key = 'swish_number') AS swish_number,
          MAX(value) FILTER (WHERE key = 'skold_kod') AS skold_code,
          MAX(value) FILTER (WHERE key = 'flipper_kod') AS flipper_code
        FROM settings
        WHERE (account.show_balance AND key = 'swish_number')
          OR (account.show_skold AND key = 'skold_kod')
          OR (account.show_flipper AND key = 'flipper_kod')
      ) AS visible_settings
    `),
      ),
    catch: readError,
  });

  const row = result.rows[0];
  if (!row) return null;
  return yield* decodeStreckaAccount(row).pipe(Effect.mapError(readError));
});
