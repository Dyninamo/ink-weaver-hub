-- 269: practice sessions' summaries, filed under real venues by Tier 3.
CREATE TABLE IF NOT EXISTS public._bak_269_home_summaries AS
  SELECT ss.* FROM public.session_summaries ss
  JOIN public.fishing_sessions fs ON fs.id = ss.session_id
  WHERE lower(trim(fs.venue_name)) = 'home'
     OR lower(trim(fs.venue_name)) LIKE 'home (%'
     OR lower(fs.venue_name) LIKE '\_\_home\_\_%';
REVOKE ALL ON public._bak_269_home_summaries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_269_home_summaries TO service_role;
ALTER TABLE public._bak_269_home_summaries ENABLE ROW LEVEL SECURITY;   -- service role only
DELETE FROM public.session_summaries ss USING public._bak_269_home_summaries b WHERE ss.id = b.id;