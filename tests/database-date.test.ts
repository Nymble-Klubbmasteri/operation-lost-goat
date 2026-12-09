import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as neon from '@neondatabase/serverless';
import * as drizzleOrm from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-http';
import parsePostgresDate from 'postgres-date';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync('app/lib/db.ts', 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

test('raw PostgreSQL dates decode consistently across Drizzle initialization orders', async () => {
  const oid = neon.types.builtins.DATE;
  const sample = '2026-03-29';
  const client = {
    async query() {
      return {
        fields: [
          { name: 'day', dataTypeID: oid },
          { name: 'label', dataTypeID: neon.types.builtins.TEXT },
        ],
        rows: [
          { day: sample, label: sample },
          { day: null, label: null },
          { day: 'infinity', label: 'infinity' },
        ],
      };
    },
  } as unknown as neon.NeonQueryFunction<false, false>;
  const dependencies: Record<string, unknown> = {
    'server-only': {},
    '@neondatabase/serverless': neon,
    'drizzle-orm': drizzleOrm,
    'drizzle-orm/neon-http': { drizzle: () => drizzle({ client }) },
    'postgres-date': parsePostgresDate,
  };

  for (const initializeFirst of [false, true]) {
    if (initializeFirst) drizzle.mock();
    const exports = {} as typeof import('../app/lib/db');
    vm.runInNewContext(compiled, {
      exports,
      process: { env: { POSTGRES_URL: 'postgresql://fixture@localhost/fixture' } },
      require(name: string) {
        assert.ok(name in dependencies, name);
        return dependencies[name];
      },
    });

    const { rows } = await exports.executeSql(drizzleOrm.sql.raw('SELECT day, label FROM fixture'));
    assert.deepEqual(rows, [
      { day: new Date(2026, 2, 29), label: sample },
      { day: null, label: null },
      { day: Infinity, label: 'infinity' },
    ]);
  }
});
