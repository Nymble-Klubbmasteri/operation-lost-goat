-- migrate:up

SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;

-- A manually applied copy must have the same column definition before dbmate tracks it.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    JOIN pg_catalog.pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = 'users'::regclass
      AND a.attname = 'session_version'
      AND a.atttypid = 'integer'::regtype
      AND a.attnotnull
      AND pg_catalog.pg_get_expr(d.adbin, d.adrelid) = '0'
  ) THEN
    RAISE EXCEPTION 'users.session_version must be an integer NOT NULL DEFAULT 0';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION bump_session_version_on_password_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.session_version := OLD.session_version + 1;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_password_session_version ON users;
CREATE TRIGGER users_password_session_version
BEFORE UPDATE OF password ON users
FOR EACH ROW
WHEN (OLD.password IS DISTINCT FROM NEW.password)
EXECUTE FUNCTION bump_session_version_on_password_change();

-- migrate:down
DO $$
BEGIN
  RAISE EXCEPTION 'Leave session versions in place to preserve password revocation history.';
END;
$$;
