import { sql } from 'drizzle-orm';
import { getDb, runQuery } from './db';
import { users } from './db-schema';
import { Data, Effect, Schema } from 'effect';
import { unstable_noStore as noStore } from 'next/cache';

const RosterMember = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  nickname: Schema.NullOr(Schema.String),
});
const decodeRoster = Schema.decodeUnknownEffect(Schema.Array(RosterMember));

class EventRosterReadError extends Data.TaggedError('EventRosterReadError')<{ cause: unknown }> {}

export const loadEventRoster = Effect.fn('loadEventRoster')(function* (
  workerIds: readonly string[],
  reserveIds: readonly string[],
) {
  const ids = [...new Set([...workerIds, ...reserveIds].filter(Boolean))];
  if (ids.length === 0) return { workers: [], reserves: [] };

  noStore();
  const readError = (cause: unknown) => new EventRosterReadError({ cause });
  const result = yield* Effect.tryPromise({
    try: () =>
      runQuery(() =>
        getDb()
          .select({ id: users.id, name: users.name, nickname: users.nickname })
          .from(users)
          .where(sql`${users.id} = ANY(${sql.param(ids)}::uuid[])`),
      ),
    catch: readError,
  });
  const members = yield* decodeRoster(result).pipe(Effect.mapError(readError));
  const names = new Map(members.map(({ id, name, nickname }) => [id, { name, nickname }]));
  const resolveNames = (ids: readonly string[]) =>
    ids.map((id) => names.get(id)).filter((member) => member !== undefined);

  return { workers: resolveNames(workerIds), reserves: resolveNames(reserveIds) };
});
