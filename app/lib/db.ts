import 'server-only';

import { types } from '@neondatabase/serverless';
import { DrizzleQueryError, sql as statement, type SQL } from 'drizzle-orm';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';

let db: NeonHttpDatabase | undefined;
const parseDate = types.getTypeParser(types.builtins.DATE);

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

export async function executeSql<Row extends Record<string, unknown> = Record<string, unknown>>(
  query: SQL,
) {
  const result = await runQuery(() => getDb().execute<Row>(query));

  // Raw SQL has no column mapper. Preserve the app's existing PostgreSQL DATE result shape.
  const dates = result.fields.filter(({ dataTypeID }) => dataTypeID === types.builtins.DATE);
  for (const { name } of dates) {
    for (const row of result.rows) {
      const rowData: Record<string, unknown> = row;
      const value = rowData[name];
      if (typeof value === 'string') rowData[name] = parseDate(value);
    }
  }

  return result;
}

export function sql<Row extends Record<string, unknown> = Record<string, unknown>>(
  parts: TemplateStringsArray,
  ...parameters: unknown[]
) {
  return executeSql<Row>(statement(parts, ...parameters.map((value) => statement.param(value))));
}
