import type { ReactNode } from 'react';
import { Effect, Result } from 'effect';
import { redirect } from 'next/navigation';
import { loadItemCatalogue } from '@/app/lib/item-catalogue';
import type { Item } from '@/app/lib/definitions';
import Pagination from '@/app/ui/pagination';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

export default async function CatalogueResults({
  path,
  searchParams,
  renderItems,
}: {
  path: string;
  searchParams: Awaited<PageProps<'/dashboard/items'>['searchParams']>;
  renderItems: (items: Item[]) => ReactNode;
}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const entry of typeof value === 'string' ? [value] : (value ?? []))
      search.append(key, entry);
  }

  const result = await Effect.runPromise(loadItemCatalogue(search).pipe(Effect.result));
  if (Result.isFailure(result)) {
    reportUnexpectedError(result.failure);
    return (
      <p role="alert" className="mt-6 rounded-lg bg-surface-light p-4 dark:bg-surface-dark">
        Sortimentet kunde inte laddas. Ladda om sidan för att försöka igen.
      </p>
    );
  }

  const { currentPage, totalPages, items } = result.success;
  if (searchParams.page !== undefined && searchParams.page !== String(currentPage)) {
    search.set('page', String(currentPage));
    redirect(`${path}?${search.toString()}`);
  }

  if (items.length === 0) {
    return (
      <p className="mt-6 rounded-lg bg-surface-light p-4 dark:bg-surface-dark">
        Inga produkter hittades.
      </p>
    );
  }

  return (
    <>
      {renderItems(items)}
      {totalPages > 1 && (
        <div className="mt-5 flex w-full justify-center">
          <Pagination totalPages={totalPages} />
        </div>
      )}
    </>
  );
}
