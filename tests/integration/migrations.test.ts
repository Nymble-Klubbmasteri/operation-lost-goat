import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { migrationFixture, postgresFixture } from './postgres.ts';

const baseline = readFileSync('drizzle/0000_baseline.sql', 'utf8');
const legacySetup = [
  baseline,
  'CREATE TABLE schema_migrations (version varchar PRIMARY KEY);',
  "INSERT INTO schema_migrations VALUES ('001');",
  "INSERT INTO users (name, email, password, is_admin) VALUES ('Fixture Admin', 'fixture@example.test', 'fixture-hash', true);",
  'INSERT INTO streck (user_id, num_streck, amount) SELECT id, 7, 100 FROM users;',
].join('\n');

const fresh = migrationFixture();
const followup = migrationFixture();
const existing = migrationFixture(legacySetup);
const drifted = migrationFixture(
  legacySetup + '\nALTER TABLE users ALTER COLUMN priority DROP DEFAULT;',
);
const noLegacyHistory = migrationFixture(baseline);

test('the fresh database can migrate concurrently and records the baseline once', async () => {
  await assert.rejects(fresh.run('status', '--exit-code'), {
    code: 1,
    stdout: /\[ \] 0000_baseline/,
  });
  assert.equal(await fresh.psql("SELECT to_regclass('drizzle.__drizzle_migrations') IS NULL"), 't');
  const runs = await Promise.all([fresh.run('migrate'), fresh.run('migrate')]);
  assert.equal(runs.filter(({ stdout }) => stdout.includes('Applied 1 migration(s).')).length, 1);
  assert.equal(await fresh.psql('SELECT count(*) FROM drizzle.__drizzle_migrations'), '1');
  assert.match((await fresh.run('status', '--exit-code')).stdout, /\[x\] 0000_baseline/);
  assert.equal(
    await fresh.psql(
      "INSERT INTO users (name, email, password) VALUES ('Fixture', 'fresh@example.test', 'fixture-hash') RETURNING is_admin;",
    ),
    'f',
  );
});

test('the reviewed baseline can adopt dbmate history without replaying DDL or changing data', async () => {
  const data = async () =>
    existing.psql(
      'SELECT name, email, is_admin, num_streck, amount FROM users JOIN streck ON users.id = streck.user_id',
    );
  const before = await data();
  await assert.rejects(existing.run('migrate'), { stderr: /Existing tables found/ });
  assert.match((await existing.run('baseline', '--check')).stdout, /match 0000_baseline/);
  assert.equal(
    await existing.psql("SELECT to_regclass('drizzle.__drizzle_migrations') IS NULL"),
    't',
  );

  await Promise.all([existing.run('baseline'), existing.run('baseline')]);
  assert.equal(await existing.psql('SELECT count(*) FROM drizzle.__drizzle_migrations'), '1');
  assert.equal(await existing.psql('SELECT version FROM schema_migrations'), '001');
  assert.equal(await data(), before);
  await existing.run('status', '--exit-code');
  assert.match((await existing.run('migrate')).stdout, /All migrations are applied/);
});

test('baseline adoption refuses schema drift and databases without the legacy history', async () => {
  await assert.rejects(drifted.run('baseline'), { stderr: /schema differs from 0000_baseline/ });
  await assert.rejects(noLegacyHistory.run('baseline'), { stderr: /no dbmate migration history/ });
  for (const fixture of [drifted, noLegacyHistory]) {
    assert.equal(
      await fixture.psql("SELECT to_regclass('drizzle.__drizzle_migrations') IS NULL"),
      't',
    );
  }
});

test('failure rolls back a new migration and editing applied SQL is rejected', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nkm-migration-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  cpSync('drizzle', join(root, 'drizzle'), { recursive: true });
  cpSync('scripts/db', join(root, 'scripts/db'), { recursive: true });
  symlinkSync(join(process.cwd(), 'node_modules'), join(root, 'node_modules'), 'dir');

  const journalPath = join(root, 'drizzle/meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const [base] = journal.entries;
  journal.entries.push({ ...base, idx: 1, when: base.when + 1, tag: '0001_fixture' });
  writeFileSync(journalPath, JSON.stringify(journal));
  const file = join(root, 'drizzle/0001_fixture.sql');
  const create = 'CREATE TABLE migration_fixture (id integer PRIMARY KEY);';
  writeFileSync(file, create + '\n--> statement-breakpoint\nINSERT INTO missing_table VALUES (1);');
  await followup.run('migrate');
  const run = followup.runner(root);

  await assert.rejects(run('migrate'), { stderr: /missing_table.*does not exist/ });
  assert.equal(await followup.psql("SELECT to_regclass('public.migration_fixture') IS NULL"), 't');
  assert.equal(await followup.psql('SELECT count(*) FROM drizzle.__drizzle_migrations'), '1');

  writeFileSync(file, create);
  assert.match((await run('migrate')).stdout, /Applied 1 migration/);
  await run('status', '--exit-code');
  writeFileSync(file, create + '\n-- changed after applying');
  await assert.rejects(run('status'), { stderr: /migration history differs/ });
});

const history = readFileSync('migrations/001_auth_permissions.sql', 'utf8');
const [up, down] = history.replace('-- migrate:up', '').split('-- migrate:down');
const legacyUsers = [
  "CREATE TABLE users (id integer PRIMARY KEY, admin varchar(255) DEFAULT 'No');",
  "INSERT INTO users (id, admin) VALUES (1, 'Yes'), (2, 'No'), (3, NULL), (4, ''),",
  "(5, 'YES'), (6, 'yes'), (7, ' Yes'), (8, 'Yes '), (9, 'true'), (10, 'unexpected');",
].join('\n');
const legacy = postgresFixture(legacyUsers);
const interrupted = postgresFixture(
  legacyUsers + '\nALTER TABLE users ADD COLUMN is_admin boolean;',
);

test('archived migration 001 still maps exact Yes and can restore the legacy values', async () => {
  await legacy.psql('BEGIN;\n' + up + '\nCOMMIT;');
  assert.equal(await legacy.psql('SELECT count(*) FROM users'), '10');
  assert.equal(await legacy.psql('SELECT id FROM users WHERE is_admin'), '1');
  assert.equal(
    await legacy.psql(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'users'
        AND column_name IN ('admin', 'is_admin')
    `),
    'is_admin|boolean|NO|false',
  );
  assert.equal(await legacy.psql('INSERT INTO users (id) VALUES (11) RETURNING is_admin;'), 'f');
  await legacy.psql('UPDATE users SET is_admin = (id = 2);');
  await legacy.psql('BEGIN;\n' + down + '\nCOMMIT;');
  assert.equal(await legacy.psql("SELECT id FROM users WHERE admin = 'Yes'"), '2');
  assert.equal(await legacy.psql('INSERT INTO users (id) VALUES (12) RETURNING admin'), 'No');
});

test('a conflicting column still aborts the archived migration without changing permissions', async () => {
  await assert.rejects(interrupted.psql('BEGIN;\n' + up + '\nCOMMIT;'), /is_admin.*already exists/);
  assert.equal(await interrupted.psql("SELECT id FROM users WHERE admin = 'Yes'"), '1');
  assert.equal(await interrupted.psql('INSERT INTO users (id) VALUES (11) RETURNING admin'), 'No');
});
