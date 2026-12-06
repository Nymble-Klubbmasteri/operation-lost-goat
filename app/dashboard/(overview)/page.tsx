import { Strecka } from '@/app/ui/dashboard/buttons';
import { lusitana } from '@/app/ui/fonts';
import { Suspense } from 'react';
import { Metadata } from 'next';
import { auth } from '@/auth';
import StreckaAccount from '@/app/ui/dashboard/strecka-account';
import Leaderboards from '@/app/ui/dashboard/leaderboards';

export const metadata: Metadata = {
  title: 'NKM',
};

export default async function Page() {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>Nymble Klubbmästeri</h1>
    );
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-md md:max-w-none">
      <h1 className={`${lusitana.className} mb-6 text-center text-xl md:text-left md:text-2xl`}>
        Nymble Klubbmästeri
      </h1>

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          <Strecka role={session.user.role} />

          <Suspense fallback={<div>Laddar saldo och koder...</div>}>
            <StreckaAccount id={session.user.id} role={session.user.role} />
          </Suspense>
        </div>

        <div className="min-w-0 space-y-6">
          <Suspense fallback={<div>Laddar topplistor...</div>}>
            <Leaderboards />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
