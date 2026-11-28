import { fetchEventById, fetchUserById } from '@/app/lib/data';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { auth } from '@/auth';
import SeeEvent from '@/app/ui/events/see-event';
import { canViewEvent } from '@/app/lib/event-visibility';

export const metadata: Metadata = {
  title: 'Event',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id || !session.user.role) {
    notFound();
  }

  const event = await fetchEventById(id);
  if (!event || !canViewEvent(session.user.role, event.type)) notFound();

  const user = await fetchUserById(session.user.id);
  if (!user) notFound();

  return (
    <main>
      <SeeEvent event={event} user_id={user.id} />
    </main>
  );
}
