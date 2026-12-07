CREATE TABLE IF NOT EXISTS public._bak_270_summaries AS SELECT * FROM public.session_summaries;
ALTER TABLE public._bak_270_summaries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bak_270_summaries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_270_summaries TO service_role;