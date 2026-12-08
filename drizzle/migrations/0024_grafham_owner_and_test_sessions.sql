-- 276: April 2026 Grafham diary sessions, written before sessions carried an owner.
CREATE TABLE public._bak_276_session_owner AS
SELECT id, user_id, edited_at FROM public.fishing_sessions
 WHERE id IN ('5eab0bf5-6c45-4d7b-b76c-e2fa5dc711a5',
              '303ff2bf-139c-4c41-a45c-1f17d478199b',
              'd66bde7a-90bd-41f0-b5eb-0ea1ed19d02e');

-- 276: placeholder sessions of the early web diary (2099 dates, placeholder user ids).
CREATE TABLE public._bak_276_test_sessions AS
SELECT * FROM public.fishing_sessions
 WHERE id IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
CREATE TABLE public._bak_276_test_events AS
SELECT * FROM public.session_events
 WHERE session_id IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');

REVOKE ALL ON public._bak_276_session_owner, public._bak_276_test_sessions, public._bak_276_test_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_276_session_owner, public._bak_276_test_sessions, public._bak_276_test_events TO service_role;
ALTER TABLE public._bak_276_session_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bak_276_test_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bak_276_test_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE n integer;
BEGIN
  UPDATE public.fishing_sessions
     SET user_id = '43928498-a5f6-486c-a6ad-3e0b958d505d'
   WHERE id IN ('5eab0bf5-6c45-4d7b-b76c-e2fa5dc711a5',
                '303ff2bf-139c-4c41-a45c-1f17d478199b',
                'd66bde7a-90bd-41f0-b5eb-0ea1ed19d02e')
     AND user_id IS NULL
     AND source = 'diary';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 3 THEN RAISE EXCEPTION '276 task 1: expected 3 sessions, updated %', n; END IF;

  DELETE FROM public.session_events
   WHERE session_id IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '276 task 2: % events deleted', n;

  DELETE FROM public.fishing_sessions
   WHERE id IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002')
     AND session_date >= '2099-01-01';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION '276 task 2: expected 2 sessions, deleted %', n; END IF;
END $$;