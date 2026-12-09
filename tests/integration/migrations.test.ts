import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { migrationRunner, postgresFixture } from './postgres.ts';

const legacyUsers = `
  CREATE TABLE users (id integer PRIMARY KEY, admin varchar(255) DEFAULT 'No');
  INSERT INTO users (id, admin) VALUES
    (1, 'Yes'), (2, 'No'), (3, NULL), (4, ''), (5, 'YES'),
    (6, 'yes'), (7, ' Yes'), (8, 'Yes '), (9, 'true'), (10, 'unexpected');
`;
const { schema, psql } = postgresFixture(legacyUsers);
const dbmate = migrationRunner(schema);

before(async () => {
  await assert.rejects(dbmate('db:status', '--exit-code'), {
    code: 1,
    stdout: /\[ \].*001_auth_permissions\.sql/,
  });
  const runs = await Promise.all([dbmate('db:migrate'), dbmate('db:migrate')]);
  assert.equal(
    runs.filter(({ stdout }) => stdout.includes('Applying: 001_auth_permissions.sql')).length,
    1,
  );
  assert.equal(await psql('SELECT version FROM schema_migrations'), '001');
  await dbmate('db:status', '--exit-code');
});

test('the migration replaces the text column and grants admin only for exact Yes', async () => {
  assert.equal(await psql('SELECT count(*) FROM users'), '10');
  assert.equal(await psql('SELECT id FROM users WHERE is_admin'), '1');
  assert.equal(await psql('SELECT id FROM users WHERE is_admin IS NULL'), '');
  assert.equal(
    await psql(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'users'
        AND column_name IN ('admin', 'is_admin')
    `),
    'is_admin|boolean|NO|false',
  );
  assert.equal(await psql('INSERT INTO users (id) VALUES (11) RETURNING is_admin'), 'f');
});

const reversible = postgresFixture(legacyUsers);

test('rolling back restores the legacy schema and preserves current permissions', async () => {
  const migrate = migrationRunner(reversible.schema);
  await migrate('db:migrate');
  await reversible.psql('UPDATE users SET is_admin = (id = 2);');
  await migrate('db:rollback');
  assert.equal(await reversible.psql("SELECT id FROM users WHERE admin = 'Yes'"), '2');
  assert.equal(await reversible.psql('SELECT admin FROM users WHERE id = 1'), 'No');
  assert.equal(await reversible.psql('INSERT INTO users (id) VALUES (11) RETURNING admin'), 'No');
  await assert.rejects(migrate('db:status', '--exit-code'), {
    code: 1,
    stdout: /\[ \].*001_auth_permissions\.sql/,
  });
  await migrate('db:migrate');
  assert.equal(await reversible.psql('SELECT id FROM users WHERE is_admin'), '2');
});

const interrupted = postgresFixture(`
  ${legacyUsers}
  ALTER TABLE users ADD COLUMN is_admin boolean;
`);

test('a conflicting column aborts the conversion and leaves 001 pending', async () => {
  const migrate = migrationRunner(interrupted.schema);
  await assert.rejects(migrate('db:migrate'), { stderr: /is_admin.*already exists/ });
  assert.equal(await interrupted.psql('SELECT admin FROM users WHERE id = 1'), 'Yes');
  assert.equal(await interrupted.psql('INSERT INTO users (id) VALUES (11) RETURNING admin'), 'No');
  await assert.rejects(migrate('db:status', '--exit-code'), {
    code: 1,
    stdout: /\[ \].*001_auth_permissions\.sql/,
  });
  await interrupted.psql('ALTER TABLE users DROP COLUMN is_admin');
  await migrate('db:migrate');
  await migrate('db:status', '--exit-code');
  assert.equal(await interrupted.psql('SELECT id FROM users WHERE is_admin'), '1');
});
