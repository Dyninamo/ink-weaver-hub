-- 267: web-app events took the column default rod_index 1 while their session has only rod 0.
CREATE TABLE IF NOT EXISTS public._bak_267_rod_index AS
  SELECT e.id, e.rod_index FROM public.session_events e
  WHERE e.rod_index = 1
    AND EXISTS     (SELECT 1 FROM public.session_rods r WHERE r.session_id = e.session_id AND r.rod_index = 0)
    AND NOT EXISTS (SELECT 1 FROM public.session_rods r WHERE r.session_id = e.session_id AND r.rod_index = 1);
REVOKE ALL ON public._bak_267_rod_index FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_267_rod_index TO service_role;
ALTER TABLE public._bak_267_rod_index ENABLE ROW LEVEL SECURITY;   -- no policies: service role only
UPDATE public.session_events e SET rod_index = 0
  FROM public._bak_267_rod_index b WHERE e.id = b.id;

-- 267: short species names from the web form (and the phone before May).
CREATE TABLE IF NOT EXISTS public._bak_267_species AS
  SELECT id, species FROM public.session_events
  WHERE species IN ('Rainbow', 'Brown', 'Brook', 'Tiger', 'Blue');
REVOKE ALL ON public._bak_267_species FROM PUBLIC, anon, authenticated;
GRANT ALL ON public._bak_267_species TO service_role;
ALTER TABLE public._bak_267_species ENABLE ROW LEVEL SECURITY;
UPDATE public.session_events e SET species = CASE b.species
    WHEN 'Rainbow' THEN 'Rainbow Trout' WHEN 'Brown' THEN 'Brown Trout'
    WHEN 'Brook' THEN 'Brook Trout' WHEN 'Tiger' THEN 'Tiger Trout' WHEN 'Blue' THEN 'Blue Trout' END
  FROM public._bak_267_species b WHERE e.id = b.id;