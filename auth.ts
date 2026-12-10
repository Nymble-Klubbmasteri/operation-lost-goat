import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb, runQuery } from '@/app/lib/db';
import { users } from '@/app/lib/db-schema';
import bcrypt from 'bcrypt';
import { cache } from 'react';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

const {
  auth: readSession,
  signIn,
  signOut,
} = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      async authorize(credentials) {
        const parsed = z
          .object({ email: z.string().email(), password: z.string().min(6) })
          .safeParse(credentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        try {
          const [user] = await runQuery(() =>
            getDb()
              .select({
                id: users.id,
                name: users.name,
                email: users.email,
                password: users.password,
              })
              .from(users)
              .where(eq(users.email, email.toLowerCase())),
          );
          if (!user || !(await bcrypt.compare(password, user.password))) return null;

          return {
            id: user.id,
            name: user.name,
            email: user.email,
          };
        } catch (error) {
          reportUnexpectedError(error);
          throw new Error('Failed to verify credentials.');
        }
      },
    }),
  ],
  callbacks: {
    async session({ session, token }) {
      const id = typeof token.id === 'string' ? token.id : token.sub;
      if (id) session.user.id = id;
      return session;
    },
  },
});

export { signIn, signOut };

// For operations that check permissions in their own database statement, such as Strecka.
export const getSessionIdentity = cache(readSession);

// React shares this result within a render. Each new server request reads current permissions.
export const auth = cache(async () => {
  const session = await getSessionIdentity();
  if (!session?.user?.id) return null;
  const { id } = session.user;

  const [permissions] = await runQuery(() =>
    getDb()
      .select({ role: users.role, isAdmin: users.is_admin })
      .from(users)
      .where(eq(users.id, id)),
  );
  if (!permissions) return null;

  const { role, isAdmin } = permissions;
  return { ...session, user: { ...session.user, id, role: role ?? '', isAdmin } };
});
