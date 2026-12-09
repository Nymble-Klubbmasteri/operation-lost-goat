-- migrate:up

SET LOCAL lock_timeout = '5s';

ALTER TABLE users ALTER COLUMN admin DROP DEFAULT;
ALTER TABLE users ALTER COLUMN admin TYPE boolean
  USING (COALESCE(admin COLLATE pg_catalog."C" = 'Yes', false));
ALTER TABLE users RENAME COLUMN admin TO is_admin;
ALTER TABLE users ALTER COLUMN is_admin SET DEFAULT false, ALTER COLUMN is_admin SET NOT NULL;

-- migrate:down

SET LOCAL lock_timeout = '5s';

ALTER TABLE users ALTER COLUMN is_admin DROP DEFAULT, ALTER COLUMN is_admin DROP NOT NULL;
ALTER TABLE users ALTER COLUMN is_admin TYPE varchar(255)
  USING (CASE WHEN is_admin THEN 'Yes' ELSE 'No' END);
ALTER TABLE users RENAME COLUMN is_admin TO admin;
ALTER TABLE users ALTER COLUMN admin SET DEFAULT 'No';
