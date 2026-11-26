-- Keep BFHMS private from the Supabase Data API.
-- The Render backend connects using the database owner role and performs
-- application authorization in src/security.js.
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'bfhms'
  LOOP
    EXECUTE format('ALTER TABLE bfhms.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

REVOKE ALL ON SCHEMA bfhms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA bfhms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA bfhms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA bfhms FROM PUBLIC, anon, authenticated;
