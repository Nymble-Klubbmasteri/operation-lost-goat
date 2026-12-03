import { countAllStreck, getTopListByYear } from '@/app/lib/data';

export default async function TopListByYear() {
  const current_year = new Date().getFullYear();
  const [top_list, tot_streck] = await Promise.all([
    getTopListByYear(),
    countAllStreck(current_year),
  ]);
  const tl_length = top_list.length;

  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="text-center text-xl font-bold sm:text-left">High Score {current_year}</h2>
        <p className="text-center text-sm font-medium text-gray-600 sm:text-left dark:text-gray-300">
          Totalt:{' '}
          <span className="font-bold text-text-light dark:text-text-dark">
            {tot_streck.streck_count} streck
          </span>
        </p>
      </div>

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
            {tl_length > 0 ? (
              top_list.map((user) => (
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
                  <td className="px-3 py-4 text-right tabular-nums sm:px-6">{user.streck_count}</td>
                  <td className="hidden break-words px-6 py-4 sm:table-cell">{user.role}</td>
                </tr>
              ))
            ) : (
              <tr>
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
    </div>
  );
}
