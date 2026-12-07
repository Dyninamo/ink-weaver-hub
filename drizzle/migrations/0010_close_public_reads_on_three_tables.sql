DROP POLICY IF EXISTS "Type weights readable by all" ON public.angler_type_weights;
DROP POLICY IF EXISTS "Public can read stocking records" ON public.stocking_records;
DROP POLICY IF EXISTS "Public read harvested_events" ON public.harvested_events;

REVOKE ALL ON public.angler_type_weights FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stocking_records FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.harvested_events FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.angler_type_weights TO service_role;
GRANT ALL ON public.stocking_records TO service_role;
GRANT ALL ON public.harvested_events TO service_role;

CREATE OR REPLACE FUNCTION public.get_recent_venue_reports(p_venue text)
RETURNS TABLE(report_date text, raw_text_segment text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT h.report_date, h.raw_text_segment
  FROM public.harvested_events h
  WHERE auth.uid() IS NOT NULL
    AND p_venue IS NOT NULL
    AND h.venue_name = p_venue
  ORDER BY h.report_date DESC
  LIMIT 3
$$;

REVOKE ALL ON FUNCTION public.get_recent_venue_reports(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_venue_reports(text) TO authenticated, service_role;