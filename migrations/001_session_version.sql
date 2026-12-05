-- migrate:up

SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;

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
