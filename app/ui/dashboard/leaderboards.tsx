import { Effect, Result } from 'effect';
import { loadLeaderboards, type LeaderboardEntry } from '@/app/lib/leaderboards';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

export default async function Leaderboards() {
  const result = await Effect.runPromise(loadLeaderboards().pipe(Effect.result));
  if (Result.isFailure(result)) {
    reportUnexpectedError(result.failure);
    return <p>Topplistorna kunde inte laddas. Ladda om sidan för att försöka igen.</p>;
  }

  const leaderboards = result.success;
  return (
    <>
      <div className="min-w-0">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-center text-xl font-bold sm:text-left">High Score</h2>
          <div className="flex flex-col items-center gap-1 text-center text-sm font-medium text-gray-600 sm:items-end sm:text-right dark:text-gray-300">
            <p>
              Totalt:{' '}
              <span className="font-bold text-text-light dark:text-text-dark">
                {leaderboards.allTimeTotal} streck
              </span>
            </p>
            <p>
              Snitt:{' '}
              <span className="font-bold text-text-light dark:text-text-dark">
                {leaderboards.averagePerDay} streck/dag
              </span>
            </p>
          </div>
        </div>
        <LeaderboardTable entries={leaderboards.allTime} />
      </div>
      <div className="min-w-0">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-center text-xl font-bold sm:text-left">
            High Score {leaderboards.year}
          </h2>
          <p className="text-center text-sm font-medium text-gray-600 sm:text-left dark:text-gray-300">
            Totalt:{' '}
            <span className="font-bold text-text-light dark:text-text-dark">
              {leaderboards.yearTotal} streck
            </span>
          </p>
        </div>
        <LeaderboardTable entries={leaderboards.thisYear} />
      </div>
      <div className="min-w-0">
        <h2 className="mb-4 text-center text-xl font-bold sm:text-left">
          High Score Senaste 24 Timmar
        </h2>
        <LeaderboardTable entries={leaderboards.recent} />
      </div>
    </>
  );
}

function LeaderboardTable({ entries }: { entries: readonly LeaderboardEntry[] }) {
  return (
    <div className="w-full min-w-0">
      <table className="w-full table-fixed rounded-lg border border-gray-300 bg-surface-light text-sm shadow-md sm:text-base dark:border-gray-600 dark:bg-surface-dark">
        <thead className="bg-surface-light dark:bg-surface-dark">
          <tr className="border-b border-gray-400 dark:border-gray-500">
            <th
              scope="col"
              className="w-2/3 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-light sm:w-1/2 sm:px-6 dark:text-text-dark"
            >
              Namn
            </th>
            <th
              scope="col"
              className="w-1/3 px-3 py-3 text-right text-xs font-medium uppercase tracking-wider text-text-light sm:w-1/4 sm:px-6 dark:text-text-dark"
            >
              <span className="sm:hidden">Streck</span>
              <span className="hidden sm:inline">Antal Streck</span>
            </th>
            <th
              scope="col"
              className="hidden px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-light sm:table-cell sm:w-1/4 dark:text-text-dark"
            >
              Roll
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.length > 0 ? (
            entries.map((user) => (
              <tr
                key={user.id}
                className="border-t border-gray-300 bg-surface-light first:border-t-0 hover:bg-surface-light dark:border-gray-600 dark:bg-surface-dark dark:hover:bg-gray-700"
              >
                <td className="break-words px-3 py-4 sm:px-6">
                  <span className="block">{user.nickname}</span>
                  <span className="mt-1 block text-xs text-gray-600 sm:hidden dark:text-gray-300">
                    {user.role}
                  </span>
                </td>
                <td className="px-3 py-4 text-right tabular-nums sm:px-6">{user.streckCount}</td>
                <td className="hidden break-words px-6 py-4 sm:table-cell">{user.role}</td>
              </tr>
            ))
          ) : (
            <tr className="border-t border-gray-300 bg-surface-light first:border-t-0 dark:border-gray-600 dark:bg-surface-dark">
              <td
                colSpan={3}
                className="px-3 py-4 text-center text-text-light sm:px-6 dark:text-text-dark"
              >
                Inga streck registrerade ännu.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
