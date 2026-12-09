import Link from 'next/link';
import NavLinks from '@/app/ui/dashboard/nav-links';
import NKMLogo from '@/app/ui/acme-logo';
import { ArrowLeftStartOnRectangleIcon } from '@heroicons/react/24/outline';
import { signOut } from '@/auth';

export default async function SideNav({ role, isAdmin }: { role: string; isAdmin: boolean }) {
  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col px-4 py-4 md:max-w-none md:px-2">
      <div className="mb-3 flex h-16 items-center justify-center rounded-md p-2 md:mb-2 md:h-40 md:p-4">
        <NKMLogo className="max-h-full w-auto object-contain" />
      </div>
      <div className="flex min-w-0 flex-wrap justify-center gap-2 md:grow md:flex-col md:flex-nowrap md:justify-start md:overflow-y-auto">
        <NavLinks role={role} isAdmin={isAdmin} />
        <div className="hidden h-auto w-full grow rounded-md bg-surface-light md:block dark:bg-surface-dark"></div>
        <form
          className="w-[calc(25%-0.375rem)] flex-none md:w-full"
          action={async () => {
            'use server';
            await signOut();
          }}
        >
          <button
            aria-label="Logga ut"
            className="flex h-16 w-full flex-col items-center justify-center gap-1 rounded-md bg-surface-light px-1 py-2 text-xs font-medium hover:bg-sky-100 hover:text-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 md:h-[48px] md:flex-row md:justify-start md:gap-2 md:p-2 md:px-3 md:text-sm dark:bg-surface-dark dark:hover:bg-sky-900 dark:hover:text-blue-400"
          >
            <ArrowLeftStartOnRectangleIcon className="h-5 w-5 md:h-6 md:w-6" />
            <div>Logga ut</div>
          </button>
        </form>
      </div>
    </div>
  );
}
