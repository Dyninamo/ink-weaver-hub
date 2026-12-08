-- 274: passport returns rarely record catch times; NULL means "not recorded".
ALTER TABLE public.session_events ALTER COLUMN event_time DROP NOT NULL;
-- The DEFAULT now() stays: the apps rely on it for diary events.

-- Copy of the times cleared below (id, time), kept in case one is wanted back. No access for
-- anon or authenticated.
CREATE TABLE public._bak_274_passport_event_times AS
SELECT e.id, e.event_time
  FROM public.session_events e
  JOIN public.fishing_sessions s ON s.id = e.session_id
 WHERE s.source = 'passport'
   AND s.user_id IS NULL
   AND e.event_time IS NOT NULL;
REVOKE ALL ON public._bak_274_passport_event_times FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_274_passport_event_times TO service_role;
ALTER TABLE public._bak_274_passport_event_times ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public._bak_274_passport_event_times IS '274 backup: passport event times (invented by master''s old builder) before they were set to NULL on 2026-12-08.';

-- 274: every passport time on Supabase was invented by master's old builder. Master re-sends
-- the few recorded ones, so clear them all here.
UPDATE public.session_events e
   SET event_time = NULL
  FROM public.fishing_sessions s
 WHERE s.id = e.session_id
   AND s.source = 'passport'
   AND s.user_id IS NULL;