import 'server-only';

import { DrizzleQueryError } from 'drizzle-orm';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';

let db: NeonHttpDatabase | undefined;

export function getDb() {
  if (!db) {
    const url = process.env.POSTGRES_URL;
    if (!url) throw new Error('POSTGRES_URL is required');
    db = drizzle(url);
  }
  return db;
}

export async function runQuery<Result>(query: () => PromiseLike<Result>): Promise<Result> {
  try {
    return await query();
  } catch (error) {
    // Drizzle's wrapper includes bound values. Keep the underlying database error for callers.
    if (error instanceof DrizzleQueryError && error.cause) throw error.cause;
    throw error;
  }
}

// Vercel preview build comparison.
