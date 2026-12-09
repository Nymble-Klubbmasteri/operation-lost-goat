import { fetchUserById, fetchUserLogs, fetchUserStrecks } from '@/app/lib/data';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { auth } from '@/auth';
import { lusitana } from '@/app/ui/fonts';
import { DeleteStreckButton } from '@/app/ui/admin/accounting/buttons';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { formatCalendarDate } from '@/app/lib/utils';

export const metadata: Metadata = {
  title: 'User Balance Logs',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user.role) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du har ingen roll! :(</h1>
    );
  }

  if (!session.user.isAdmin) {
    return <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du är inte admin!</h1>;
  }

  const user = await fetchUserById(id);
  if (!user) {
    notFound();
  }

  const [user_logs, user_streck] = await Promise.all([fetchUserLogs(id), fetchUserStrecks(id)]);

  const combined = [
    ...user_logs.map((l) => ({
      id: l.id,
      day: l.time,
      amount: l.value,
      type: 'Logg',
      message:
        l.type === 'streck_refund'
          ? 'Återbetalning av streck'
          : l.type === 'balance_set'
            ? 'Saldo satt'
            : 'Insättning / Ändring',
      admin: l.admin_name || 'Okänd admin',
    })),
    ...user_streck.map((s) => ({
      id: s.id,
      day: s.time,
      amount: -(s.amount ?? 0),
      type: 'Streck',
      message: 'Streck (avdrag)',
      admin: null,
    })),
  ];

  combined.sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''));

  return (
    <main className="bg-background-light p-4 text-text-light dark:bg-background-dark dark:text-text-dark">
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Listan', href: '/dashboard/listan' },
          { label: user.name, href: `/dashboard/listan/${user.id}`, active: true },
        ]}
      />
      <h2 className="mb-2 mt-4 text-xl font-semibold">Saldohistorik</h2>
      <table className="min-w-full border text-left">
        <thead className="bg-surface-light dark:bg-surface-dark">
          <tr>
            <th className="border px-4 py-2">Datum</th>
            <th className="border px-4 py-2">Typ</th>
            <th className="border px-4 py-2">Meddelande</th>
            <th className="border px-4 py-2">Belopp</th>
            <th className="border px-4 py-2">Admin</th>
          </tr>
        </thead>
        <tbody>
          {combined.map((entry) => (
            <tr key={entry.id} className="bg-white dark:bg-gray-800">
              <td className="border px-4 py-2">{formatCalendarDate(entry.day)}</td>
              <td className="border px-4 py-2">{entry.type}</td>
              <td className="border px-4 py-2">{entry.message}</td>
              <td
                className={`border px-4 py-2 ${Number(entry.amount) < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}
              >
                {Number(entry.amount) > 0 ? '+' : ''}
                {entry.amount} kr
              </td>
              <td className="border px-4 py-2">
                {entry.admin ?? '-'}
                {entry.type === 'Streck' && <DeleteStreckButton id={entry.id} user_id={id} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
