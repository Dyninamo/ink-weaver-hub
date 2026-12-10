-- 307 Task 2: query_cache is server-only. RLS stays on with no policies.
DROP POLICY IF EXISTS "Allow public read of cached advice" ON public.query_cache;
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'query_cache' LOOP
    EXECUTE format('DROP POLICY %I ON public.query_cache', p.policyname);
  END LOOP;
END $$;
ALTER TABLE public.query_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.query_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.query_cache TO service_role;

-- 307 Task 3: two tables master publishes were missing from 306's list.
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_aliases'), ('venue_station_map')
ON CONFLICT DO NOTHING;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.sync_allowed_tables WHERE table_name IN ('venue_aliases','venue_station_map')) <> 2 THEN
    RAISE EXCEPTION '307: venue_aliases / venue_station_map missing from sync_allowed_tables';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sync_allowed_tables WHERE table_name IN ('fishing_sessions','session_events')) THEN
    RAISE EXCEPTION '307: diary tables must stay off sync_allowed_tables';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'query_cache') THEN
    RAISE EXCEPTION '307: query_cache still has a policy';
  END IF;
  IF has_table_privilege('anon', 'public.query_cache', 'SELECT')
     OR has_table_privilege('authenticated', 'public.query_cache', 'SELECT') THEN
    RAISE EXCEPTION '307: query_cache still readable by anon/authenticated';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.query_cache', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION '307: service_role lost query_cache access';
  END IF;
END $$;