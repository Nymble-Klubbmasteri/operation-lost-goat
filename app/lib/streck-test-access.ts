import 'server-only';

import { auth } from '@/auth';
import { sql } from '@vercel/postgres';

export async function canTestStreck() {
  // Use account IDs, since profile email addresses can change. An empty list disables the tool.
  const allowedIds = (process.env.STRECK_TEST_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  if (!allowedIds.length) return false;

  const session = await auth();
  const id = session?.user?.id;
  if (!id || !allowedIds.includes(id.toLowerCase())) return false;

  // Do not rely on the admin claim stored at sign-in.
  const { rows } = await sql<{ allowed: boolean }>`
    SELECT TRUE AS allowed FROM users WHERE id = ${id} AND admin = 'Yes'
  `;
  return rows[0]?.allowed === true;
}
