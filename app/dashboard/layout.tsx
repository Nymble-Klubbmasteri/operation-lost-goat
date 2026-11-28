import SideNav from '@/app/ui/dashboard/sidenav';
import { auth } from '@/auth';
import { lusitana } from '../ui/fonts';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  if (!session?.user?.id) {
    return (
      <h1 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>
        ERROR: SESSION
      </h1>
    );
  }

  return (
    <div className="flex min-h-[100dvh] min-w-0 flex-col md:h-screen md:min-h-0 md:flex-row md:overflow-hidden bg-background-light text-text-light dark:bg-background-dark dark:text-text-dark">
      <div className="w-full flex-none md:w-64">
        <SideNav role={session.user.role} admin={session.user.admin} />
      </div>
      <div className="min-w-0 flex-1 p-4 sm:p-6 md:overflow-y-auto lg:p-8">{children}</div>
    </div>
  );
}
