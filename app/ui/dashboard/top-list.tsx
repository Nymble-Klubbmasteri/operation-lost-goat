import { averageStreckPerDay, countAllStreck, getTopList } from '@/app/lib/data';
// wiiii

export default async function TopList() {
  const top_list = await getTopList();
  const tot_streck = await countAllStreck(0);
  const average_streck = await averageStreckPerDay();
  const tl_length = top_list.length;

  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="text-center text-xl font-bold sm:text-left">High Score</h2>
        <div className="flex flex-col gap-1 text-sm font-medium text-gray-600 dark:text-gray-300 items-center text-center sm:items-end sm:text-right">
          <p>
            Totalt: <span className="font-bold text-text-light dark:text-text-dark">{tot_streck.streck_count} streck</span>
          </p>
          <p>
            Snitt: <span className="font-bold text-text-light dark:text-text-dark">{average_streck.average_streck_per_day} streck/dag</span>
          </p>
        </div>
      </div>

      <div className="w-full min-w-0">
        <table className="w-full table-fixed text-sm sm:text-base bg-surface-light dark:bg-surface-dark border border-gray-300 dark:border-gray-600 shadow-md rounded-lg">
          <thead className="bg-surface-light dark:bg-surface-dark">
            <tr className="border-b border-gray-400 dark:border-gray-500">
              <th scope="col" className="w-2/3 px-3 py-3 text-left text-xs font-medium text-text-light dark:text-text-dark uppercase tracking-wider sm:w-1/2 sm:px-6">Namn</th>
              <th scope="col" className="w-1/3 px-3 py-3 text-right text-xs font-medium text-text-light dark:text-text-dark uppercase tracking-wider sm:w-1/4 sm:px-6"><span className="sm:hidden">Streck</span><span className="hidden sm:inline">Antal Streck</span></th>
              <th scope="col" className="hidden px-6 py-3 sm:w-1/4 text-left text-xs font-medium text-text-light dark:text-text-dark uppercase tracking-wider sm:table-cell">Roll</th>
            </tr>
          </thead>
          <tbody>
            {tl_length > 0 ? (
              top_list.map((user) => (
                <tr key={user.id} className="border-t border-gray-300 dark:border-gray-600 first:border-t-0 bg-surface-light dark:bg-surface-dark hover:bg-surface-light dark:hover:bg-gray-700">
                  <td className="break-words px-3 py-4 sm:px-6">
                    <span className="block">{user.nickname}</span>
                    <span className="mt-1 block text-xs text-gray-600 dark:text-gray-300 sm:hidden">{user.role}</span>
                  </td>
                  <td className="px-3 py-4 text-right tabular-nums sm:px-6">{user.streck_count}</td>
                  <td className="hidden break-words px-6 py-4 sm:table-cell">{user.role}</td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-gray-300 dark:border-gray-600 first:border-t-0 bg-surface-light dark:bg-surface-dark">
                <td colSpan={3} className="px-3 py-4 text-center text-text-light dark:text-text-dark sm:px-6">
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
