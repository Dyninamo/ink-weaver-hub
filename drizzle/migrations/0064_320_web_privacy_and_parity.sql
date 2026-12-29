CREATE TABLE public.legal_acceptances (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('terms', 'ai')),
  version text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  source text NOT NULL CHECK (source IN ('signup', 'web', 'phone')),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, version)
);
ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.legal_acceptances FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.legal_acceptances TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.legal_acceptances_id_seq TO authenticated, service_role;
GRANT SELECT, INSERT ON public.legal_acceptances TO authenticated;
CREATE POLICY legal_acceptances_read_own ON public.legal_acceptances FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY legal_acceptances_insert_own ON public.legal_acceptances FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND source IN ('web', 'phone'));
-- The time is the server's, whatever a client sends.
CREATE OR REPLACE FUNCTION public.legal_acceptances_stamp() RETURNS trigger
  LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN NEW.accepted_at := now(); RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- 306 S3: no fallback to the email prefix; DisplayNameGate asks for a name when this is ''.
  INSERT INTO public.user_profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.raw_user_meta_data->>'display_name', ''), NULLIF(NEW.raw_user_meta_data->>'full_name', ''), NULLIF(NEW.raw_user_meta_data->>'name', ''), ''))
  ON CONFLICT (id) DO NOTHING;
  IF length(NEW.raw_user_meta_data->>'terms_version') BETWEEN 1 AND 40 THEN
    INSERT INTO public.legal_acceptances (user_id, kind, version, source)
    VALUES (NEW.id, 'terms', NEW.raw_user_meta_data->>'terms_version', 'signup')
    ON CONFLICT (user_id, kind, version) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
INSERT INTO public.legal_acceptances (user_id, kind, version, source, accepted_at)
SELECT u.id, 'terms', u.raw_user_meta_data->>'terms_version', 'signup', u.created_at
FROM auth.users u
WHERE length(u.raw_user_meta_data->>'terms_version') BETWEEN 1 AND 40
ON CONFLICT (user_id, kind, version) DO NOTHING;
CREATE TRIGGER legal_acceptances_stamp BEFORE INSERT ON public.legal_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.legal_acceptances_stamp();
ALTER TABLE public.user_preferences ADD COLUMN IF NOT EXISTS objected_at timestamptz;
-- Set by the server only: the moment sharing goes off; cleared when it comes back on.
CREATE OR REPLACE FUNCTION public.user_preferences_objected_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.share_diary_for_advice IS FALSE THEN
    IF TG_OP = 'UPDATE' AND OLD.share_diary_for_advice IS FALSE THEN
      NEW.objected_at := OLD.objected_at;
    ELSE
      NEW.objected_at := now();
    END IF;
  ELSE
    NEW.objected_at := NULL;
  END IF;
  RETURN NEW;
END $$;
UPDATE public.user_preferences SET objected_at = updated_at
  WHERE share_diary_for_advice IS FALSE AND objected_at IS NULL;

CREATE TRIGGER user_preferences_objected_at BEFORE INSERT OR UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.user_preferences_objected_at();
REVOKE EXECUTE ON FUNCTION public.get_recent_venue_reports(text) FROM PUBLIC, anon, authenticated;
DO $$
DECLARE r record; j jsonb; n integer := 0;
BEGIN
  FOR r IN SELECT id, notes FROM public.session_events
           WHERE event_type = 'catch' AND kept_released IS NULL AND notes LIKE '{%' LOOP
    BEGIN j := r.notes::jsonb; EXCEPTION WHEN others THEN j := NULL; END;
    IF j ->> 'kept_released' IN ('kept', 'released') THEN
      UPDATE public.session_events SET kept_released = j ->> 'kept_released' WHERE id = r.id;
      n := n + 1;
    END IF;
  END LOOP;
  RAISE NOTICE '320 kept_released backfilled: % rows', n;
END $$;

DO $$ BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.legal_acceptances'::regclass) THEN RAISE EXCEPTION 'legal RLS missing'; END IF;
 IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='legal_acceptances') <> 2 THEN RAISE EXCEPTION 'legal policies wrong'; END IF;
 IF has_table_privilege('anon','public.legal_acceptances','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'anon legal access'; END IF;
 IF has_function_privilege('anon','public.get_recent_venue_reports(text)','execute') OR has_function_privilege('authenticated','public.get_recent_venue_reports(text)','execute') THEN RAISE EXCEPTION 'report access'; END IF;
END $$;
