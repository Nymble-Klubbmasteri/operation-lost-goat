import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { sql } from '@vercel/postgres';
import bcrypt from 'bcrypt';
import { cache } from 'react';
import { reportUnexpectedError } from '@/app/lib/report-unexpected-error';

declare module 'next-auth' {
  interface User {
    sessionVersion?: number;
  }

  interface Session {
    sessionVersion?: number;
  }
}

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
          const { rows } = await sql<{
            id: string;
            name: string;
            email: string;
            password: string;
            session_version: number;
          }>`
            SELECT id, name, email, password, session_version FROM users
            WHERE email = ${email.toLowerCase()}
          `;
          const user = rows[0];
          if (!user || !(await bcrypt.compare(password, user.password))) return null;

          return {
            id: user.id,
            name: user.name,
            email: user.email,
            sessionVersion: user.session_version,
          };
        } catch (error) {
          reportUnexpectedError(error);
          throw new Error('Failed to verify credentials.');
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.sessionVersion = user.sessionVersion;
      return token;
    },
    async session({ session, token }) {
      const id = typeof token.id === 'string' ? token.id : token.sub;
      if (id) session.user.id = id;
      // Cookies issued before the migration start at version zero.
      session.sessionVersion = typeof token.sessionVersion === 'number' ? token.sessionVersion : 0;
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

  const { rows } = await sql<{ role: string | null; isAdmin: boolean }>`
    SELECT role, is_admin AS "isAdmin"
    FROM users WHERE id = ${id} AND session_version = ${session.sessionVersion ?? 0}
  `;
  const permissions = rows[0];
  if (!permissions) return null;

  const { role, isAdmin } = permissions;
  return { ...session, user: { ...session.user, id, role: role ?? '', isAdmin } };
});
