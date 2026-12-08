-- 277: may this user's diary feed advice for everyone? (REPORTS_LAYER_SPEC §4.7)
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS share_diary_for_advice boolean NOT NULL DEFAULT true;

-- 277: June 2026 diary sessions fished on the River Bain (owner, 2026-12-08).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.venues_new WHERE venue_id = 'LS-BAIN') THEN
    RAISE EXCEPTION '277: venue LS-BAIN is not in venues_new';
  END IF;
END $$;

CREATE TABLE public._bak_277_bain_sessions AS
SELECT id, venue_id, venue_name, edited_at FROM public.fishing_sessions
 WHERE id IN ('25f19015-489b-46d9-a749-8ae7ad97cb65', '54fafdb4-380b-49a5-92e5-1444521de3ff',
              '6388cb60-1661-4672-83dd-299de17dadc9', 'cc1d4a87-8600-45b2-aa70-1b7b52f763e7',
              'e23c4b15-e32c-4010-aa8c-d6ed59b82814');

ALTER TABLE public._bak_277_bain_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bak_277_bain_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_277_bain_sessions TO service_role;

DO $$
DECLARE n integer;
BEGIN
  UPDATE public.fishing_sessions
     SET venue_id = 'LS-BAIN', venue_name = 'River Bain', edited_at = now()
   WHERE id IN ('25f19015-489b-46d9-a749-8ae7ad97cb65', '54fafdb4-380b-49a5-92e5-1444521de3ff',
                '6388cb60-1661-4672-83dd-299de17dadc9', 'cc1d4a87-8600-45b2-aa70-1b7b52f763e7',
                'e23c4b15-e32c-4010-aa8c-d6ed59b82814')
     AND venue_name = 'River Ure';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 5 THEN
    RAISE EXCEPTION '277: expected 5 sessions moved to the River Bain, got %', n;
  END IF;
END $$;