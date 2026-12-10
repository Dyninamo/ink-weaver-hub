-- 304 Task E: session_summaries is written by the server only.
DROP POLICY IF EXISTS "Users can insert own session summaries" ON public.session_summaries;
DROP POLICY IF EXISTS "Users can update own session summaries" ON public.session_summaries;
REVOKE INSERT, UPDATE ON public.session_summaries FROM PUBLIC, anon, authenticated;

-- 304 Task C: a share may only name the caller's own query.
DROP POLICY IF EXISTS "Users can create shares" ON public.shared_reports;
CREATE POLICY "Users can create shares" ON public.shared_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = created_by
    AND EXISTS (SELECT 1 FROM public.queries q WHERE q.id = query_id AND q.user_id = auth.uid())
  );

-- 304 Task C: atomic view counter, service role only.
CREATE FUNCTION public.increment_shared_report_view(p_id uuid)
RETURNS integer
LANGUAGE sql
SET search_path TO 'public'
AS $$
  UPDATE public.shared_reports
     SET view_count = coalesce(view_count, 0) + 1
   WHERE id = p_id
  RETURNING view_count;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_shared_report_view(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_shared_report_view(uuid) TO service_role;

-- 304 Task B: a typed venue address is stored as a suggestion, never sent to.
CREATE OR REPLACE FUNCTION public.validate_vo_email_source()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.email_source NOT IN ('scraped', 'user_submitted', 'user_submitted_pending') THEN
    RAISE EXCEPTION 'Invalid venue_outreach email_source: %', NEW.email_source;
  END IF;
  IF NEW.status NOT IN ('pending', 'sent', 'failed', 'bounced', 'opted_out', 'pending_review') THEN
    RAISE EXCEPTION 'Invalid venue_outreach status: %', NEW.status;
  END IF;
  RETURN NEW;
END;
$function$;

-- 304 Task F: OpenWeather answers kept for 30 minutes per (endpoint, lat, lon to 2 decimals).
CREATE TABLE public.openweather_cache (
  endpoint text NOT NULL CHECK (endpoint IN ('forecast', 'weather')),
  lat numeric(6,2) NOT NULL,
  lon numeric(6,2) NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  PRIMARY KEY (endpoint, lat, lon)
);
REVOKE ALL ON public.openweather_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.openweather_cache TO service_role;
ALTER TABLE public.openweather_cache ENABLE ROW LEVEL SECURITY;
CREATE INDEX openweather_cache_fetched_at_idx ON public.openweather_cache (fetched_at);
COMMENT ON TABLE public.openweather_cache IS '304: server-only cache of OpenWeather answers; no anon/authenticated access.';