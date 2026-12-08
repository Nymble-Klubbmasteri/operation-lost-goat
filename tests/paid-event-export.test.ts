import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as effect from 'effect';

const calendarDate = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync('app/lib/calendar-date.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  {
    exports: calendarDate,
    require(name: string) {
      assert.equal(name, 'effect');
      return effect;
    },
  },
);

const source = ts.transpileModule(readFileSync('app/api/admin/export/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// The session refresh PR replaces the legacy admin string with a boolean.
const admin = { user: { role: 'Marskalk', admin: 'Yes', isAdmin: true } };
const member = { user: { role: 'Marskalk', admin: 'No', isAdmin: false } };

function exportRequest(
  session: typeof admin | null,
  fetchPaidEvents: (from: string, to: string) => Promise<unknown[]>,
  query: Record<string, string> = {},
  reportUnexpectedError: (error: unknown) => void = () => assert.fail('Unexpected error report'),
) {
  const exports = {} as {
    GET: (request: { nextUrl: { searchParams: URLSearchParams } }) => Promise<Response>;
  };
  vm.runInNewContext(source, {
    exports,
    Response,
    require(name: string) {
      if (name === 'effect') return effect;
      if (name === '@/auth') return { auth: async () => session };
      if (name === '@/app/lib/report-unexpected-error') return { reportUnexpectedError };
      if (name === '@/app/lib/paid-event-export') {
        return {
          loadPaidEventExport: (from: string, to: string) =>
            effect.Effect.tryPromise(() => fetchPaidEvents(from, to)),
        };
      }
      if (name === '@/app/lib/calendar-date') return calendarDate;
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports.GET({ nextUrl: { searchParams: new URLSearchParams(query) } });
}

test('paid event export checks admin access before validating or reading', async () => {
  for (const session of [null, member]) {
    const response = await exportRequest(session, assert.fail);
    assert.equal(response.status, 404);
  }
});

test('a valid same-day date range retains the existing JSON export', async () => {
  const events = [{ id: 'fixture-event', workers: [] }];
  const response = await exportRequest(
    admin,
    async (from, to) => {
      assert.equal(from, '2024-02-29');
      assert.equal(to, '2024-02-29');
      return events;
    },
    { date_from: '2024-02-29', date_to: '2024-02-29' },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), events);
});

test('a tab opened before deployment can still export with its old default date', async () => {
  const response = await exportRequest(
    admin,
    async (from, to) => {
      assert.equal(from, '2026-12-03');
      assert.equal(to, '2026-12-04');
      return [];
    },
    { date_from: 'Thu Dec 03 2026', date_to: '2026-12-04' },
  );
  assert.equal(response.status, 200);
});

test('missing, malformed, impossible and reversed dates fail before reading the database', async () => {
  const invalidQueries: Record<string, string>[] = [
    { date_from: '2026-02-01' },
    { date_from: '02/01/2026', date_to: '2026-03-01' },
    { date_from: '2026-02-29', date_to: '2026-03-01' },
    { date_from: '2026-03-02', date_to: '2026-03-01' },
  ];
  for (const query of invalidQueries) {
    const response = await exportRequest(admin, assert.fail, query);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_date_range' });
  }
});

test('database failures report once and return a generic export error', async () => {
  const databaseFailure = new Error('Private fixture database details');
  const reports: unknown[] = [];
  const response = await exportRequest(
    admin,
    async () => {
      throw databaseFailure;
    },
    { date_from: '2026-02-01', date_to: '2026-03-01' },
    (error) => reports.push(error),
  );
  assert.equal(reports.length, 1);
  assert.ok(reports[0] instanceof Error);
  assert.equal(reports[0].cause, databaseFailure);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'export_failed' });
});
