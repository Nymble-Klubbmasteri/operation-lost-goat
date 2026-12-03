import NextAuth from 'next-auth';
import { authConfig } from '@/auth.config';
import Credentials from 'next-auth/providers/credentials';
import { z } from 'zod';
import { sql } from '@vercel/postgres';
import { type User } from '@/app/lib/definitions';
import bcrypt from 'bcrypt';
import { cache } from 'react';

async function getUser(email: string): Promise<User | undefined> {
  try {
    const user = await sql<User>`SELECT * FROM users WHERE email=${email}`;
    // console.log("Fetched User from DB:", user.rows[0]); // Debugging
    // test

    return user.rows[0];
  } catch (error) {
    console.error('Failed to fetch user:', error);
    throw new Error('Failed to fetch user.');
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
        const parsedCredentials = z
          .object({ email: z.string().email(), password: z.string().min(6) })
          .safeParse(credentials);

        if (parsedCredentials.success) {
          var { email, password } = parsedCredentials.data;
          email = email.toLowerCase();
          const user = await getUser(email);
          if (!user) {
            // console.log("no user");
            return null;
          }
          const passwordsMatch = await bcrypt.compare(password, user.password);
          if (passwordsMatch) {
            // console.log("Auth User:", user);
            return user;
          } else {
            console.log('Passwords do not match!');
          }
        } else {
          console.log('Parsed:', parsedCredentials.error);
        }

        console.log('Invalid credentials');
        return null;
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

  const { rows } = await sql<Pick<User, 'role' | 'admin'>>`
    SELECT role, admin FROM users WHERE id = ${id}
  `;
  const permissions = rows[0];
  if (!permissions) return null;

  return { ...session, user: { ...session.user, id, ...permissions } };
});
