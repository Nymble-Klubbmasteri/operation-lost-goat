import { Suspense } from 'react';
import MemberGallery from '@/app/components/member-gallery';
import MemberNav from '@/app/components/member-nav';
import { fetchMembersByRole } from '@/app/lib/data';

export default async function Members({
  role,
  is_dashboard,
}: {
  role: string;
  is_dashboard: boolean;
}) {
  const members = await fetchMembersByRole(role);

  return (
    <div className="mx-auto max-w-6xl p-4">
      <h1 className="mb-4 text-center text-3xl font-bold">NKM Medlemmar</h1>

      <MemberNav is_dashboard={is_dashboard} />
      <Suspense
        fallback={
          <div className="flex h-64 items-center justify-center">
            <div className="text-xl font-semibold">Loading members...</div>
          </div>
        }
      >
        <MemberGallery members={members} />
      </Suspense>
    </div>
  );
}
