import Search from '@/app/ui/search';
import Table from '@/app/ui/items/table';
import CatalogueResults from '@/app/ui/items/catalogue-results';
import { ItemsTableSkeleton } from '@/app/ui/skeletons';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { auth } from '@/auth';
import Breadcrumbs from '@/app/ui/breadcrumbs';

export const metadata: Metadata = {
  title: 'Sortiment',
};

export default async function Page({ searchParams }: PageProps<'/dashboard/items'>) {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  if (!session?.user?.role) {
    return null;
  }

  const search = await searchParams;

  return (
    <main>
      <Breadcrumbs breadcrumbs={[{ label: 'Sortiment', href: '/dashboard/items', active: true }]} />
      <div className="mt-4 flex items-center justify-between gap-2 md:mt-8">
        <Search placeholder="Sök bland sortiment..." />
      </div>
      <Suspense key={JSON.stringify([search.query, search.page])} fallback={<ItemsTableSkeleton />}>
        <CatalogueResults
          path="/dashboard/items"
          searchParams={search}
          renderItems={(items) => <Table items={items} />}
        />
      </Suspense>
    </main>
  );
}
