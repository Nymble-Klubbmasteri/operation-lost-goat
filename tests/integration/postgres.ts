import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before } from 'node:test';
import { promisify } from 'node:util';

type SqlValue = string | number | boolean | null;

export function sqlLiteral(value: SqlValue): string {
  return value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;
}

export function migrationRunner(schema: string) {
  const fixtureUrl = process.env.POSTGRES_TEST_DATABASE_URL;
  assert.ok(
    fixtureUrl,
    'Set POSTGRES_TEST_DATABASE_URL to the disposable container’s published port',
  );
  const url = new URL(fixtureUrl);
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    'Use a loopback connection for the PostgreSQL fixture',
  );
  url.searchParams.set('search_path', schema);

  const runCommand = promisify(execFile);
  return (script: 'db:status' | 'db:migrate' | 'db:rollback', ...args: string[]) =>
    runCommand('npm', ['run', script, '--', ...args], {
      env: { ...process.env, MIGRATION_DATABASE_URL: url.href },
      timeout: 20_000,
    });
}

export function postgresFixture(setup: string) {
  const container = process.env.POSTGRES_TEST_CONTAINER;
  assert.ok(container, 'Set POSTGRES_TEST_CONTAINER to a disposable PostgreSQL container');
  const schema = `test_${randomUUID().replaceAll('-', '')}`;

  const args = [
    'exec',
    '-i',
    container,
    'psql',
    '-XAtq',
    '-U',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
  ];

  function psql(statement: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        'docker',
        args,
        { encoding: 'utf8', timeout: 15_000 },
        (error, stdout, stderr) => {
          if (error) reject(new Error(stderr.trim() || error.message, { cause: error }));
          else resolve(stdout.trim());
        },
      );
      // The subprocess can exit before reading stdin. Its exit error carries the diagnostic.
      child.stdin?.on('error', () => {});
      child.stdin?.end(`SET search_path TO ${schema};\n${statement}\n`);
    });
  }

  before(() => psql(`CREATE SCHEMA ${schema};\n${setup}`));
  after(() => psql(`DROP SCHEMA IF EXISTS ${schema} CASCADE;`));

  function query(statement: string, values: SqlValue[]) {
    const args = values.length ? `(${values.map(sqlLiteral).join(',')})` : '';
    return psql(`PREPARE fixture_query AS ${statement}; EXECUTE fixture_query${args};`);
  }

  function execute(parts: TemplateStringsArray, ...values: SqlValue[]) {
    const statement = parts.reduce(
      (sql, part, index) => sql + (index ? `$${index}` : '') + part,
      '',
    );
    return query(statement, values);
  }

  return { schema, psql, execute, query };
}
