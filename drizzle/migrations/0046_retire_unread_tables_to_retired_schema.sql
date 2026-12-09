-- Prompt 301: move (not drop) the unread tables into a schema the API does not expose.
-- Undo: ALTER TABLE retired.<t> SET SCHEMA public; (views last). Grants and policies travel with the table.
CREATE SCHEMA IF NOT EXISTS retired;
REVOKE ALL ON SCHEMA retired FROM PUBLIC, anon, authenticated;
COMMENT ON SCHEMA retired IS '301: tables nothing reads, kept until a later prompt drops them. Not exposed by the API.';

ALTER VIEW public.report_weather_summary SET SCHEMA retired;
ALTER VIEW public.model_inputs_ready SET SCHEMA retired;

ALTER TABLE public.weather_daily SET SCHEMA retired;
ALTER TABLE public.youtube_atoms SET SCHEMA retired;
ALTER TABLE public.fly_suitability_truth SET SCHEMA retired;
ALTER TABLE public._bak_267_rod_index SET SCHEMA retired;
ALTER TABLE public._bak_267_species SET SCHEMA retired;
ALTER TABLE public._bak_269_home_summaries SET SCHEMA retired;
ALTER TABLE public._bak_270_summaries SET SCHEMA retired;
ALTER TABLE public._bak_276_session_owner SET SCHEMA retired;
ALTER TABLE public._bak_276_test_sessions SET SCHEMA retired;
ALTER TABLE public._bak_279_ids SET SCHEMA retired;
ALTER TABLE public._bak_279_session_summaries SET SCHEMA retired;
ALTER TABLE public._bak_279_sessions SET SCHEMA retired;
ALTER TABLE public._bak_279_session_trails SET SCHEMA retired;
ALTER TABLE public._bak_279_venue_stats SET SCHEMA retired;
ALTER TABLE public.flies_legacy_20260423 SET SCHEMA retired;
ALTER TABLE public.venues SET SCHEMA retired;
ALTER TABLE public.colours SET SCHEMA retired;

DELETE FROM public.sync_targets WHERE table_name IN (
  'weather_daily','youtube_atoms','fly_suitability_truth','flies_legacy_20260423','venues','colours');