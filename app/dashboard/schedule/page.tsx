import Table from '@/app/ui/schedule/table';
import { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { auth } from '@/auth';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import type { ScheduleView } from '@/app/lib/schedule';

export const metadata: Metadata = {
  title: 'Mitt Schema',
};

export default async function Page({ searchParams }: PageProps<'/dashboard/schedule'>) {
  const session = await auth();

  if (!session?.user?.id) return null;

  const { view: requestedView } = await searchParams;
  const view: ScheduleView = requestedView === 'all' ? 'all' : 'upcoming';
  const showingAll = view === 'all';

  return (
    <main>
      <Breadcrumbs breadcrumbs={[{ label: 'Schema', href: '/dashboard/schedule', active: true }]} />
      <div className="mb-4 mt-6 flex justify-end">
        <Link
          href={showingAll ? '/dashboard/schedule' : '/dashboard/schedule?view=all'}
          prefetch={false}
          scroll={false}
          className="inline-flex min-h-11 items-center rounded-md border border-gray-300 px-3 text-sm font-medium hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-600 dark:hover:bg-gray-800"
        >
          {showingAll ? 'Dölj tidigare event' : 'Visa tidigare event'}
        </Link>
      </div>
      <Suspense key={view} fallback={<output>Laddar schemat...</output>}>
        <Table userId={session.user.id} view={view} />
      </Suspense>
    </main>
  );
}
