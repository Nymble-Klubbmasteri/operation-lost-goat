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
import { Data, Effect, Option, Schema } from 'effect';

export const metadata: Metadata = {
  title: 'Event',
};

type SearchParams = Partial<Record<'query' | 'page' | 'sort' | 'order', string | string[]>>;

const decodePage = Schema.decodeUnknownOption(
  Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(1)),
);
const decodeSort = Schema.decodeUnknownOption(Schema.Literals(['name', 'date']));
const decodeOrder = Schema.decodeUnknownOption(Schema.Literals(['DESC', 'ASC']));

class EventListReadError extends Data.TaggedError('EventListReadError')<{ cause: unknown }> {}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const loadEvents = Effect.fn('loadVisibleEvents')(function* (
  params: SearchParams | undefined,
  role: string,
) {
  // Match URLSearchParams.get(), which the search input uses for its initial value.
  const query = firstParam(params?.query) ?? '';
  const page = Option.getOrUndefined(decodePage(firstParam(params?.page))) ?? 1;
  const sort = Option.getOrUndefined(decodeSort(firstParam(params?.sort))) ?? 'date';
  const order = Option.getOrUndefined(decodeOrder(firstParam(params?.order))) ?? 'ASC';
  const result = yield* Effect.tryPromise({
    try: () => fetchVisibleEventsPage(query, page, role, sort, order),
    catch: (cause) => new EventListReadError({ cause }),
  });
  return { ...result, query, sort, order };
});

export default async function Page({ searchParams }: { searchParams?: Promise<SearchParams> }) {
  const session = await auth();
  if (!session?.user?.id || !session.user.role) notFound();

  const sp = await searchParams;
  const { events, currentPage, totalPages, query, sort, order } = await Effect.runPromise(
    loadEvents(sp, session.user.role),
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
