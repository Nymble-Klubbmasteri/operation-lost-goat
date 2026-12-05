import Search from '@/app/ui/search';
import FormTable from '@/app/ui/admin/items/form-table';
import CatalogueResults from '@/app/ui/items/catalogue-results';
import { CreateForm } from '@/app/ui/admin/items/form';
import { lusitana } from '@/app/ui/fonts';
import { ItemsTableSkeleton } from '@/app/ui/skeletons';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { auth } from '@/auth';
import Breadcrumbs from '@/app/ui/breadcrumbs';

export const metadata: Metadata = {
  title: 'Administrera Sortiment',
};

export default async function Page({ searchParams }: PageProps<'/dashboard/admin/items'>) {
  const session = await auth();
  if (!session?.user.role) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du har ingen roll! :(</h1>
    );
  }
  if (session.user.admin !== 'Yes') {
    return <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Du är inte admin!</h1>;
  }

  const search = await searchParams;

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Administrera Sortiment', href: '/dashboard/admin/items', active: true },
        ]}
      />
      <div className="mt-4 flex items-center justify-between gap-2 md:mt-8">
        <Search placeholder="Sök bland sortiment..." />
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 md:mt-4">
        <CreateForm />
      </div>
      <Suspense key={JSON.stringify([search.query, search.page])} fallback={<ItemsTableSkeleton />}>
        <CatalogueResults
          path="/dashboard/admin/items"
          searchParams={search}
          renderItems={(items) => <FormTable items={items} />}
        />
      </Suspense>
    </main>
  );
}
