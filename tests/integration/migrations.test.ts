import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { migrationRunner, postgresFixture } from './postgres.ts';

const { schema, psql } = postgresFixture(`
  CREATE TABLE users (
    id integer PRIMARY KEY,
    password text NOT NULL DEFAULT 'fixture-hash',
    admin varchar(255) DEFAULT 'No'
  );
  INSERT INTO users (id, admin) VALUES
    (1, 'Yes'), (2, 'No'), (3, NULL), (4, ''), (5, 'YES'),
    (6, 'yes'), (7, ' Yes'), (8, 'Yes '), (9, 'true'), (10, 'unexpected');
`);
const dbmate = migrationRunner(schema);

before(async () => {
  await assert.rejects(dbmate('db:status', '--exit-code'), {
    code: 1,
    stdout: /\[ \].*001_session_version\.sql[\s\S]*\[ \].*002_admin_boolean\.sql/,
  });
  const runs = await Promise.all([dbmate('db:migrate'), dbmate('db:migrate')]);
  for (const migration of ['001_session_version.sql', '002_admin_boolean.sql']) {
    assert.equal(runs.filter(({ stdout }) => stdout.includes(`Applying: ${migration}`)).length, 1);
  }
  assert.equal(await psql('SELECT version FROM schema_migrations ORDER BY version'), '001\n002');
  await dbmate('db:status', '--exit-code');
});

test('upgrades preserve all existing users and grant access only for exact Yes', async () => {
  assert.equal(await psql('SELECT COUNT(*) FROM users'), '10');
  assert.equal(await psql('SELECT id FROM users WHERE is_admin'), '1');
  assert.equal(await psql('SELECT id FROM users WHERE is_admin IS NULL'), '');
  assert.equal(await psql('SELECT admin FROM users WHERE id = 5'), 'YES');
});

test('legacy and boolean writes stay in sync during rollout', async () => {
  const flags = 'RETURNING admin, is_admin, session_version';
  assert.equal(await psql(`INSERT INTO users (id, admin) VALUES (11, 'Yes') ${flags}`), 'Yes|t|0');
  assert.equal(
    await psql(`INSERT INTO users (id, is_admin) VALUES (12, true) ${flags}`),
    'Yes|t|0',
  );
  assert.equal(await psql(`INSERT INTO users (id) VALUES (13) ${flags}`), 'No|f|0');
  assert.equal(await psql(`INSERT INTO users (id, admin) VALUES (14, NULL) ${flags}`), 'No|f|0');
  assert.equal(
    await psql(`INSERT INTO users (id, admin, is_admin) VALUES (15, 'Yes', false) ${flags}`),
    'No|f|0',
  );

  assert.equal(await psql(`UPDATE users SET is_admin = false WHERE id = 11 ${flags}`), 'No|f|0');
  assert.equal(await psql(`UPDATE users SET admin = 'Yes' WHERE id = 11 ${flags}`), 'Yes|t|0');
  assert.equal(await psql(`UPDATE users SET admin = 'YES' WHERE id = 12 ${flags}`), 'No|f|0');
  assert.equal(await psql(`UPDATE users SET is_admin = true WHERE id = 12 ${flags}`), 'Yes|t|0');
  assert.equal(await psql(`UPDATE users SET admin = NULL WHERE id = 12 ${flags}`), 'No|f|0');
});

test('changing a password and admin flag together keeps both triggers effective', async () => {
  await psql('INSERT INTO users (id, is_admin) VALUES (16, true)');
  assert.equal(
    await psql(`
      UPDATE users SET password = 'new-fixture-hash', is_admin = false
      WHERE id = 16 RETURNING admin, is_admin, session_version
    `),
    'No|f|1',
  );
});
