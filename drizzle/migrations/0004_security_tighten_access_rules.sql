-- 1. clear_table: backend only
REVOKE EXECUTE ON FUNCTION public.clear_table(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clear_table(text) TO service_role;

-- 2. basic_advice: service-role writes only
DROP POLICY IF EXISTS "Allow authenticated insert basic advice" ON public.basic_advice;
DROP POLICY IF EXISTS "Allow authenticated update basic advice" ON public.basic_advice;

-- 3. reference_data: no direct user writes; narrow RPC + admin seed
DROP POLICY IF EXISTS "Authenticated users can insert reference data" ON public.reference_data;
DROP POLICY IF EXISTS "Authenticated users can update reference data" ON public.reference_data;

CREATE POLICY "Admin can insert reference data" ON public.reference_data
  FOR INSERT TO authenticated
  WITH CHECK (((select auth.jwt()) ->> 'email') = 'nick.dyne@gmail.com');
CREATE POLICY "Admin can update reference data" ON public.reference_data
  FOR UPDATE TO authenticated
  USING (((select auth.jwt()) ->> 'email') = 'nick.dyne@gmail.com')
  WITH CHECK (((select auth.jwt()) ->> 'email') = 'nick.dyne@gmail.com');

CREATE OR REPLACE FUNCTION public.record_reference_value(p_category text, p_value text, p_venue text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_value text := btrim(coalesce(p_value, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_category IS NULL OR p_category NOT IN ('depth', 'method', 'spot', 'line', 'fly', 'retrieve') THEN
    RAISE EXCEPTION 'Invalid category';
  END IF;
  IF length(v_value) = 0 OR length(v_value) > 60 THEN
    RAISE EXCEPTION 'Invalid value';
  END IF;
  IF p_category <> 'spot' THEN
    v_venue := NULL;
  ELSIF v_venue IS NOT NULL AND length(v_venue) > 120 THEN
    RAISE EXCEPTION 'Invalid venue';
  END IF;

  SELECT id INTO v_id
    FROM public.reference_data
   WHERE category = p_category
     AND value = v_value
     AND venue IS NOT DISTINCT FROM v_venue
   ORDER BY usage_count DESC NULLS LAST
   LIMIT 1;

  IF v_id IS NOT NULL THEN
    UPDATE public.reference_data
       SET usage_count = coalesce(usage_count, 0) + 1
     WHERE id = v_id;
  ELSE
    BEGIN
      INSERT INTO public.reference_data (category, value, venue, usage_count)
      VALUES (p_category, v_value, v_venue, 1);
    EXCEPTION WHEN unique_violation THEN
      UPDATE public.reference_data
         SET usage_count = coalesce(usage_count, 0) + 1
       WHERE category = p_category AND value = v_value AND venue IS NOT DISTINCT FROM v_venue;
    END;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_reference_value(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_reference_value(text, text, text) TO authenticated, service_role;

-- 4. share_views: only the backend records views
DROP POLICY IF EXISTS "Anyone can insert share views" ON public.share_views;

-- 5. shared_reports / share_links: no listing of share tokens
DROP POLICY IF EXISTS "Anyone can view by token" ON public.shared_reports;
DROP POLICY IF EXISTS "share_links_public_read" ON public.share_links;
CREATE POLICY "Owners can read own share links" ON public.share_links
  FOR SELECT TO authenticated
  USING (profile_id = (select public.get_my_profile_id()));

-- 6. verification_scores: fish owner only
DROP POLICY IF EXISTS "Authenticated users can read verification scores" ON public.verification_scores;
CREATE POLICY "Owners can read own verification scores" ON public.verification_scores
  FOR SELECT TO authenticated
  USING (fish_id IN (SELECT nf.fish_id FROM public.notable_fish nf
                      WHERE nf.profile_id = (select public.get_my_profile_id())));

-- 7. fish_witnesses: witness or fish owner
DROP POLICY IF EXISTS "Authenticated users can read witnesses" ON public.fish_witnesses;
CREATE POLICY "Witness or fish owner can read witnesses" ON public.fish_witnesses
  FOR SELECT TO authenticated
  USING (profile_id = (select public.get_my_profile_id())
      OR fish_id IN (SELECT nf.fish_id FROM public.notable_fish nf
                      WHERE nf.profile_id = (select public.get_my_profile_id())));

-- 8. card_reactions: group members only
DROP POLICY IF EXISTS "Group members can read reactions" ON public.card_reactions;
CREATE POLICY "Group members can read reactions" ON public.card_reactions
  FOR SELECT TO authenticated
  USING (
    card_id IN (SELECT sc.card_id FROM public.social_cards sc
                 WHERE sc.group_id IN (SELECT public.get_my_group_ids()))
    OR reply_id IN (SELECT r.reply_id FROM public.card_replies r
                      JOIN public.social_cards sc ON sc.card_id = r.card_id
                     WHERE sc.group_id IN (SELECT public.get_my_group_ids()))
  );

-- 9. leaderboard_entries: signed-in; group boards only for members
DROP POLICY IF EXISTS "Authenticated users can read leaderboard" ON public.leaderboard_entries;
CREATE POLICY "Signed-in users can read leaderboards they belong to" ON public.leaderboard_entries
  FOR SELECT TO authenticated
  USING (group_id IS NULL OR group_id IN (SELECT public.get_my_group_ids()));

-- 10. venue_daily_cards: affiliated users only
DROP POLICY IF EXISTS "Affiliated users can read venue cards" ON public.venue_daily_cards;
CREATE POLICY "Affiliated users can read venue cards" ON public.venue_daily_cards
  FOR SELECT TO authenticated
  USING (venue_id IN (SELECT va.venue_id FROM public.venue_affiliations va
                       WHERE va.profile_id = (select public.get_my_profile_id())));

-- 11. session_venue_map: backend only
DROP POLICY IF EXISTS "Public read session_venue_map" ON public.session_venue_map;

-- 12. notable-fish photos: own folder only
DROP POLICY IF EXISTS "Authenticated users can view notable fish photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own photos" ON storage.objects;
CREATE POLICY "notable_fish_user_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'notable-fish' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "notable_fish_user_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'notable-fish' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "notable_fish_user_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'notable-fish' AND (storage.foldername(name))[1] = (select auth.uid())::text);