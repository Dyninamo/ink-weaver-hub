-- ===== S3: public_profiles not readable by anon; no email-derived display name =====
REVOKE ALL ON public.public_profiles FROM anon;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- 306 S3: no fallback to the email prefix; DisplayNameGate asks for a name when this is ''.
  INSERT INTO public.user_profiles (id, display_name)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(NEW.raw_user_meta_data->>'display_name', ''),
      NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
      NULLIF(NEW.raw_user_meta_data->>'name', ''),
      ''
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$function$;

-- ===== S4: share_links written by the service role only; get_share_link returns four fields =====
DROP POLICY IF EXISTS share_links_auth_insert ON public.share_links;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.share_links FROM PUBLIC, anon, authenticated;

UPDATE public.share_links
   SET card_snapshot = card_snapshot - 'avatar_colour' - 'inviter_avatar_colour' - 'initials' - 'inviter_initials'
 WHERE card_snapshot ?| array['avatar_colour','inviter_avatar_colour','initials','inviter_initials'];

DROP FUNCTION IF EXISTS public.get_share_link(text);
CREATE FUNCTION public.get_share_link(p_token text)
 RETURNS TABLE(link_id uuid, type text, card_snapshot jsonb, expires_at timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.link_id, s.type, s.card_snapshot, s.expires_at
    from share_links s
   where s.token = p_token
     and (s.expires_at is null or s.expires_at > now())
   limit 1
$function$;
REVOKE EXECUTE ON FUNCTION public.get_share_link(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_share_link(text) TO anon, authenticated, service_role;

-- ===== S5: angler_venue_stats is server-written only =====
DROP POLICY IF EXISTS "Users can insert own angler venue stats" ON public.angler_venue_stats;
DROP POLICY IF EXISTS "Users can update own angler venue stats" ON public.angler_venue_stats;
DROP POLICY IF EXISTS "Users can delete own angler venue stats" ON public.angler_venue_stats;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.angler_venue_stats FROM PUBLIC, anon, authenticated;

-- repair: rows with no summary go; the rest are rebuilt from the summaries
DELETE FROM public.angler_venue_stats a
 WHERE NOT EXISTS (SELECT 1 FROM public.session_summaries s
                    WHERE s.user_id = a.user_id AND s.venue_id = a.venue_id);
UPDATE public.angler_venue_stats SET general_ability = NULL WHERE general_ability IS NOT NULL;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT user_id, venue_id FROM public.angler_venue_stats LOOP
    PERFORM public.recompute_angler_venue_stats(r.user_id, r.venue_id);
  END LOOP;
  FOR r IN SELECT DISTINCT venue_id FROM (
             SELECT venue_id FROM public.angler_venue_stats
             UNION SELECT venue_id FROM public.venue_stats) v
           WHERE venue_id IS NOT NULL LOOP
    PERFORM public.recompute_venue_stats(r.venue_id);
  END LOOP;
END $$;

DO $$
DECLARE role_name text; priv text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    FOREACH priv IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
      IF has_table_privilege(role_name, 'public.angler_venue_stats', priv) THEN
        RAISE EXCEPTION '306 S5: % still holds % on angler_venue_stats', role_name, priv;
      END IF;
      IF has_table_privilege(role_name, 'public.share_links', priv) THEN
        RAISE EXCEPTION '306 S4: % still holds % on share_links', role_name, priv;
      END IF;
    END LOOP;
  END LOOP;
  IF has_table_privilege('anon', 'public.public_profiles', 'SELECT') THEN
    RAISE EXCEPTION '306 S3: anon still reads public_profiles';
  END IF;
END $$;

-- ===== S7: per-recipient cap lookup =====
CREATE INDEX IF NOT EXISTS outbound_email_log_fn_recipient_sent
  ON public.outbound_email_log (function_name, recipient, sent_at DESC);

-- ===== S10: venue request caps cannot be skipped =====
CREATE OR REPLACE FUNCTION public.venue_requests_enforce_caps()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS NULL OR NEW.source NOT IN ('phone','pwa') THEN
    RETURN NEW;
  END IF;
  -- 306 S10: the client cannot backdate a request past the 24-hour count, and two requests
  -- from one user are counted one after the other.
  NEW.created_at := now();
  PERFORM pg_advisory_xact_lock(hashtext('venue_requests_caps'), hashtext(NEW.user_id::text));
  -- A resend of a request already filed is left to ON CONFLICT DO NOTHING.
  IF EXISTS (SELECT 1 FROM public.venue_requests WHERE request_id = NEW.request_id) THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.venue_requests
       WHERE user_id = NEW.user_id AND created_at > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'venue request limit reached: 5 requests in 24 hours'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM public.venue_requests
       WHERE user_id = NEW.user_id AND status IN ('pending','provisional')) >= 20 THEN
    RAISE EXCEPTION 'venue request limit reached: 20 requests pending'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $function$;