import Pagination from '@/app/ui/pagination';
import Search from '@/app/ui/search';
import Table from '@/app/ui/events/table';
import { EventsTableSkeleton } from '@/app/ui/skeletons';
import { Suspense } from 'react';
import { loadVisibleEvents } from '@/app/lib/event-list';
import { notFound, redirect } from 'next/navigation';
import { Metadata } from 'next';
import { auth } from '@/auth';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { Effect } from 'effect';

export const metadata: Metadata = {
  title: 'Event',
};

export default async function Page({ searchParams }: PageProps<'/dashboard/events'>) {
  const session = await auth();
  if (!session?.user?.id || !session.user.role) notFound();

  const rawSearch = await searchParams;
  const search = new URLSearchParams();
  // Keep repeated values so the loader and the search input can both use the first one.
  for (const [key, value] of Object.entries(rawSearch)) {
    for (const entry of typeof value === 'string' ? [value] : (value ?? [])) {
      search.append(key, entry);
    }
  }
  const { events, currentPage, totalPages, query, sort, order } = await Effect.runPromise(
    loadVisibleEvents(search, session.user.role),
  );

  // Old bookmarks may refer to pages removed by the corrected visibility count.
  if (rawSearch.page !== undefined && rawSearch.page !== String(currentPage)) {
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
