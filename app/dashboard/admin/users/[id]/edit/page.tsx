import Form from '@/app/ui/admin/users/form';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { fetchUserById } from '@/app/lib/data';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { auth } from '@/auth';
import { lusitana } from '@/app/ui/fonts';
import { SetBalanceButton } from '@/app/ui/admin/accounting/buttons';

export const metadata: Metadata = {
  title: 'User',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user.role) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du har ingen roll! :(</h1>
    );
  }
  if (session.user.admin !== 'Yes') {
    return <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du är inte admin!</h1>;
  }

  if (!session.user.id) {
    return <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du har inget id!</h1>;
  }

  const user = await fetchUserById(id);
  if (!user) {
    notFound();
  }
  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Användare', href: '/dashboard/admin/users' },
          {
            label: 'Redigera',
            href: `/dashboard/admin/users/${id}/edit`,
            active: true,
          },
        ]}
      />
      <div className="mb-4 flex items-center gap-3">
        <p>Saldo: {user.balance} kr</p>
        <SetBalanceButton userId={user.id} balance={user.balance} />
      </div>
      <Form user={user} />
    </main>
  );
}
