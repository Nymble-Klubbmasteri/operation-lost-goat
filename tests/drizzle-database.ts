import type { NeonQueryFunction } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

export function drizzleReads(
  read: (statement: string, values: unknown[]) => Promise<{ rows: unknown[] }>,
) {
  const client = {
    async query(statement: string, values: unknown[], options: { arrayMode: boolean }) {
      const result = await read(statement, values);
      return {
        ...result,
        rows: options.arrayMode
          ? result.rows.map((row) => Object.values(row as Record<string, unknown>))
          : result.rows,
      };
    },
  };
  const db = drizzle({ client: client as unknown as NeonQueryFunction<false, false> });
  return { getDb: () => db, runQuery: <T>(query: () => PromiseLike<T>) => query() };
}
