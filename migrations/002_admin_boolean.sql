-- migrate:up

SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN is_admin boolean;
UPDATE users SET is_admin = COALESCE(admin COLLATE pg_catalog."C" = 'Yes', false);
ALTER TABLE users ALTER COLUMN is_admin SET NOT NULL;

-- While the previous release can still write admin, either column can be the
-- input. Leave is_admin without a column default so inserts can distinguish
-- an omitted flag from an explicit false.
CREATE FUNCTION sync_users_admin_flag()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := COALESCE(NEW.is_admin, NEW.admin COLLATE pg_catalog."C" = 'Yes', false);
  ELSIF NEW.is_admin IS NOT DISTINCT FROM OLD.is_admin
      AND NEW.admin COLLATE pg_catalog."C" IS DISTINCT FROM OLD.admin COLLATE pg_catalog."C" THEN
    NEW.is_admin := COALESCE(NEW.admin COLLATE pg_catalog."C" = 'Yes', false);
  END IF;

  NEW.admin := CASE WHEN NEW.is_admin THEN 'Yes' ELSE 'No' END;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_admin_flag_sync
BEFORE INSERT OR UPDATE OF admin, is_admin ON users
FOR EACH ROW EXECUTE FUNCTION sync_users_admin_flag();

-- migrate:down
DO $$
BEGIN
  RAISE EXCEPTION 'Keep the admin flag migration applied during application rollback.';
END;
$$;
