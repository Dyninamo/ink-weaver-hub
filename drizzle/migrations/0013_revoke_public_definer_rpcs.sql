-- 266: these definer functions are for the cron job and service-role callers only.
-- PUBLIC held EXECUTE by default, so the anon key could call them over /rest/v1/rpc.
REVOKE EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid)   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purge_expired_verification_codes()       FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.auto_end_stale_diary_sessions(integer)   TO service_role;
GRANT  EXECUTE ON FUNCTION public.increment_notable_fish_witnesses(uuid)   TO service_role;
GRANT  EXECUTE ON FUNCTION public.purge_expired_verification_codes()       TO service_role;