CREATE TABLE public.fly_month_rank (
  water_type_id integer NOT NULL,
  month integer NOT NULL,
  pattern_name text NOT NULL,
  rank integer NOT NULL,
  suitability text NOT NULL,
  in_plan integer NOT NULL,
  ban_classes text,
  PRIMARY KEY (water_type_id, month, pattern_name)
);
REVOKE ALL ON public.fly_month_rank FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fly_month_rank TO anon, authenticated;
GRANT ALL ON public.fly_month_rank TO service_role;
ALTER TABLE public.fly_month_rank ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Fly order is catalogue data" ON public.fly_month_rank
  FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('fly_month_rank') ON CONFLICT DO NOTHING;