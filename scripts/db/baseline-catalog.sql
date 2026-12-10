WITH app_tables AS (
  SELECT oid, relname, relkind, relrowsecurity, relforcerowsecurity
  FROM pg_catalog.pg_class
  WHERE relnamespace = 'public'::regnamespace
    AND relkind IN ('r', 'p')
    AND relname <> 'schema_migrations'
)
SELECT jsonb_build_array('table', relname, relkind, relrowsecurity, relforcerowsecurity) AS shape
FROM app_tables
UNION ALL
SELECT jsonb_build_array(
  'column', t.relname, a.attname, format_type(a.atttypid, a.atttypmod),
  a.attnotnull, a.attidentity, a.attgenerated, pg_get_expr(d.adbin, d.adrelid), col.collname
)
FROM app_tables t
JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
LEFT JOIN pg_catalog.pg_collation col ON col.oid = a.attcollation
UNION ALL
SELECT jsonb_build_array('constraint', t.relname, c.conname, c.convalidated, pg_get_constraintdef(c.oid))
FROM app_tables t
JOIN pg_catalog.pg_constraint c ON c.conrelid = t.oid AND c.contype IN ('p', 'f', 'u', 'c', 'x')
UNION ALL
SELECT jsonb_build_array('index', t.relname, i.indisvalid, pg_get_indexdef(i.indexrelid))
FROM app_tables t
JOIN pg_catalog.pg_index i ON i.indrelid = t.oid
WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.conindid = i.indexrelid)
UNION ALL
SELECT jsonb_build_array('policy', tablename, policyname, permissive, roles, cmd, qual, with_check)
FROM pg_catalog.pg_policies
WHERE schemaname = 'public';
