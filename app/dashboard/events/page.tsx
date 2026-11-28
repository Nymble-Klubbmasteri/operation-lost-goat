import Pagination from '@/app/ui/pagination';
import Search from '@/app/ui/search';
import Table from '@/app/ui/events/table';
import { EventsTableSkeleton } from '@/app/ui/skeletons';
import { Suspense } from 'react';
import { fetchVisibleEventsPage } from '@/app/lib/data';
import { notFound, redirect } from 'next/navigation';
import { Metadata } from 'next';
import { auth } from '@/auth';
import Breadcrumbs from '@/app/ui/breadcrumbs';

export const metadata: Metadata = {
  title: 'Event',
};

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{
    query?: string;
    page?: string;
    sort?: 'name' | 'date';
    order?: 'DESC' | 'ASC';
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id || !session.user.role) notFound();

  const sp = await searchParams;
  const query = sp?.query || '';
  const sort = sp?.sort === 'name' ? 'name' : 'date';
  const order = sp?.order === 'DESC' ? 'DESC' : 'ASC'; // Default to ASC
  const { events, currentPage, totalPages } = await fetchVisibleEventsPage(
    query,
    Number(sp?.page ?? 1),
    session.user.role,
    sort,
    order,
  );

  // Old bookmarks may refer to pages removed by the corrected visibility count.
  if (sp?.page !== undefined && sp.page !== String(currentPage)) {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    params.set('page', String(currentPage));
    params.set('sort', sort);
    params.set('order', order);
    redirect(`/dashboard/events?${params.toString()}`);
  }

  return (
    <main>
      <Breadcrumbs breadcrumbs={[{ label: 'Event', href: '/dashboard/events', active: true }]} />
      <div className="flex items-center justify-between gap-2 md:mt-8">
        <Search placeholder="Sök bland event..." />
      </div>
      <Suspense key={query + currentPage} fallback={<EventsTableSkeleton />}>
        <Table events={events} session={session} query={query} sort={sort} order={order} />
      </Suspense>
      {totalPages > 1 && (
        <div className="mt-5 flex w-full justify-center">
          <Pagination totalPages={totalPages} />
        </div>
      )}
    </main>
  );
}
