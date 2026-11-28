import { Strecka } from '@/app/ui/dashboard/buttons';
import { lusitana } from '@/app/ui/fonts';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { auth } from '@/auth';
import SaldoBox from '@/app/ui/dashboard/saldo';
import TopList from '@/app/ui/dashboard/top-list';
import TopListByYear from '@/app/ui/dashboard/top-list-year';
import TopListByDate from '@/app/ui/dashboard/top-list-date';
import { SessionProvider } from 'next-auth/react';
import Skold_Kod from '@/app/ui/dashboard/skold_kod';
import Flipper_kod from '@/app/ui/dashboard/flipper_kod';

export const metadata: Metadata = {
  title: 'NKM',
};

export default async function Page() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>
        Nymble Klubbmästeri
      </h1>
    );
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-md md:max-w-none">
      <h1 className={`${lusitana.className} mb-6 text-center text-xl md:text-left md:text-2xl`}>
        Nymble Klubbmästeri
      </h1>

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {/* Left column with Strecka and SaldoBox */}
        <div className="min-w-0 space-y-6">
          <Suspense fallback={<div>Laddar Strecka...</div>}>
            <SessionProvider>
              <Strecka id={session.user.id} role={session.user.role} />
            </SessionProvider>
          </Suspense>

          <Suspense fallback={<div>Laddar Saldo...</div>}>
            <SaldoBox id={session.user.id} role={session.user.role} />
          </Suspense>

          <div className="grid grid-cols-2 gap-3">
            <Suspense fallback={<div>Laddar Skölden Kod...</div>}>
              <Skold_Kod id={session.user.id} role={session.user.role} />
            </Suspense>

            <Suspense fallback={<div>Laddar Flipper Kod...</div>}>
              <Flipper_kod id={session.user.id} role={session.user.role} />
            </Suspense>
          </div>
        </div>

        {/* Right column with TopList (table) */}
        <div className="min-w-0 space-y-6">
          <Suspense fallback={<div>Laddar Top List...</div>}>
            <TopList />
          </Suspense>
          <Suspense fallback={<div>Laddar Top List by year...</div>}>
            <TopListByYear />
          </Suspense>
          <Suspense fallback={<div>Laddar Top List last 24 hours...</div>}>
            <TopListByDate />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
