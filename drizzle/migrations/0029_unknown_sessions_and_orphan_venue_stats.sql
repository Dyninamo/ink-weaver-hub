CREATE TABLE public._bak_279_ids (id uuid PRIMARY KEY, keep boolean NOT NULL);
INSERT INTO public._bak_279_ids VALUES
('20d9c8e8-1e2e-46d5-9860-f1ed6d6d0a1e', true),
('9b2090d3-939b-46fe-9c0d-a0c3c1362298', false),
('5998d15f-2f23-4463-a8fe-4527379c1856', false),
('09ff3d53-38c1-4a16-80f7-38bf2dce21b1', false),
('0725eabb-19bc-4b41-85ad-c2abd883bacf', false),
('0b7ebfdb-65a3-4fa5-96d9-cf88fa60097e', false),
('ddd041c2-d8ea-46f5-8c3c-5d6fe7385873', false),
('8bb39feb-69ac-4092-a843-574c1dd67b0a', false),
('c6823e4e-a131-41ea-8f84-b6270649bd9c', false),
('bef76585-c438-4db1-914d-113fa57bdb8d', false),
('2aa20a3e-6311-4177-9c55-9aca8516d120', false),
('928d139b-1121-4eae-ab64-b0ffd8b605e5', false),
('4e1ca4f1-639a-4f82-ba6d-7ddeeced2b30', false);

CREATE TABLE public._bak_279_sessions AS
SELECT * FROM public.fishing_sessions WHERE id IN (SELECT id FROM public._bak_279_ids);
CREATE TABLE public._bak_279_session_events AS
SELECT * FROM public.session_events WHERE session_id IN (SELECT id FROM public._bak_279_ids);
CREATE TABLE public._bak_279_session_summaries AS
SELECT * FROM public.session_summaries WHERE session_id IN (SELECT id FROM public._bak_279_ids);
CREATE TABLE public._bak_279_session_trails AS
SELECT * FROM public.session_trails WHERE session_id IN (SELECT id FROM public._bak_279_ids);
CREATE TABLE public._bak_279_venue_stats AS
SELECT * FROM public.venue_stats WHERE venue_id IN (
 '5428149d-3b37-4ea8-b71b-bdc6793e90c6','a3bf4a9d-e6f1-421b-a74c-988362461198',
 'aa53eea7-c4b4-4bc5-bf68-33910b0ef6bd','d1f0c592-06ae-465e-b17a-ee16febaf0e9',
 'f2a7869a-42f3-462b-9521-f77c68e96132');

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['_bak_279_ids','_bak_279_sessions','_bak_279_session_events','_bak_279_session_summaries','_bak_279_session_trails','_bak_279_venue_stats'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('COMMENT ON TABLE public.%I IS %L', t, 'Backup for prompt 279 (2026-12-08). Not read by the app.');
  END LOOP;
END $$;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.fishing_sessions
   WHERE id IN (SELECT id FROM public._bak_279_ids) AND venue_name = 'Unknown' AND user_id IS NOT NULL;
  IF n <> 13 THEN RAISE EXCEPTION '279: expected 13 owned Unknown sessions, found %', n; END IF;

  SELECT count(*) INTO n FROM public._bak_279_venue_stats;
  IF n <> 5 THEN RAISE EXCEPTION '279: expected 5 venue_stats backup rows, found %', n; END IF;

  -- Task 1
  UPDATE public.fishing_sessions
     SET venue_id = 'AW-GRAFHAM', venue_name = 'Grafham Water', edited_at = now()
   WHERE id = '20d9c8e8-1e2e-46d5-9860-f1ed6d6d0a1e' AND venue_name = 'Unknown';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION '279 task 1: expected 1 row, got %', n; END IF;

  -- Task 2
  DELETE FROM public.fishing_sessions
   WHERE id IN (SELECT id FROM public._bak_279_ids WHERE NOT keep) AND venue_name = 'Unknown';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 12 THEN RAISE EXCEPTION '279 task 2: expected 12 rows, got %', n; END IF;

  SELECT count(DISTINCT id) INTO n FROM public.diary_tombstones
   WHERE id IN (SELECT id FROM public._bak_279_ids WHERE NOT keep);
  IF n <> 12 THEN RAISE EXCEPTION '279 task 2: expected 12 tombstones, got %', n; END IF;

  -- Task 3
  DELETE FROM public.venue_stats v
   WHERE v.venue_id IN (SELECT venue_id FROM public._bak_279_venue_stats)
     AND NOT EXISTS (SELECT 1 FROM public.session_summaries s WHERE s.venue_id = v.venue_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 5 THEN RAISE EXCEPTION '279 task 3: expected 5 rows, got %', n; END IF;
END $$;