import { auth } from '@/auth';

export async function GET() {
  const session = await auth();
  const permissions = session && { role: session.user.role, isAdmin: session.user.isAdmin };
  return Response.json(permissions, {
    status: permissions ? 200 : 401,
    headers: { 'Cache-Control': 'no-store' },
  });
}
