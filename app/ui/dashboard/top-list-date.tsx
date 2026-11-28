import { CurrencyDollarIcon } from '@heroicons/react/24/outline';
import { getTopListLast24Hours } from '@/app/lib/data';
// wiiii

export default async function TopListByDate() {
  var top_list = await getTopListLast24Hours();
  const tl_length = top_list.length;

  return (
    <div className="min-w-0">
      <h2 className="mb-4 text-center text-xl font-bold sm:text-left">
        High Score Senaste 24 Timmar
      </h2>

      <div className="w-full min-w-0">
        <table className="w-full table-fixed rounded-lg border border-gray-300 bg-surface-light text-sm shadow-md dark:border-gray-600 dark:bg-surface-dark sm:text-base">
          <thead className="bg-surface-light dark:bg-surface-dark">
            <tr className="border-b border-gray-400 dark:border-gray-500">
              <th
                scope="col"
                className="w-2/3 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-light dark:text-text-dark sm:w-1/2 sm:px-6"
              >
                Namn
              </th>
              <th
                scope="col"
                className="w-1/3 px-3 py-3 text-right text-xs font-medium uppercase tracking-wider text-text-light dark:text-text-dark sm:w-1/4 sm:px-6"
              >
                <span className="sm:hidden">Streck</span>
                <span className="hidden sm:inline">Antal Streck</span>
              </th>
              <th
                scope="col"
                className="hidden px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-text-light dark:text-text-dark sm:table-cell sm:w-1/4"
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
                    <span className="mt-1 block text-xs text-gray-600 dark:text-gray-300 sm:hidden">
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
                  className="px-3 py-4 text-center text-text-light dark:text-text-dark sm:px-6"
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
