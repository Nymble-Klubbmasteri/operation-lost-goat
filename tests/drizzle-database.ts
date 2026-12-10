import type { NeonQueryFunction } from '@neondatabase/serverless';
import { DrizzleQueryError, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-http';
import { PgDialect } from 'drizzle-orm/pg-core';

export function drizzleReads<Value>(
  read: (statement: string, values: Value[]) => Promise<{ rows: unknown[] }>,
) {
  const client = {
    async query(statement: string, values: unknown[], options: { arrayMode: boolean }) {
      const result = await read(statement, values as Value[]);
      return {
        ...result,
        rows: options.arrayMode
          ? result.rows.map((row) => Object.values(row as Record<string, unknown>))
          : result.rows,
      };
    },
  };
  const db = drizzle({ client: client as unknown as NeonQueryFunction<false, false> });
  return {
    getDb: () => db,
    async runQuery<T>(query: () => PromiseLike<T>) {
      try {
        return await query();
      } catch (error) {
        throw error instanceof DrizzleQueryError && error.cause ? error.cause : error;
      }
    },
  };
}

export function drizzleExecutor<Value, Result>(
  run: (statement: string, values: Value[]) => Promise<Result>,
) {
  const dialect = new PgDialect();
  const db = {
    execute(query: SQL) {
      const { sql, params } = dialect.sqlToQuery(query);
      return run(sql, params as Value[]);
    },
  };
  return { getDb: () => db, runQuery: <T>(query: () => PromiseLike<T>) => query() };
}
