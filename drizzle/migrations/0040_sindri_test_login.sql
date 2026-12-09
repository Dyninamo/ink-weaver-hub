-- 291: a third test owner.
ALTER TABLE public.test_fixtures DROP CONSTRAINT test_fixtures_agent_check;
ALTER TABLE public.test_fixtures ADD CONSTRAINT test_fixtures_agent_check
  CHECK (agent IN ('claude', 'lovable', 'sindri'));

INSERT INTO public.test_fixtures (kind, id, note, agent)
VALUES ('user', 'd7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1', 'Sindri test login', 'sindri');

-- The sign-up trigger already made the profile; only the display name is set (no-op if already right).
UPDATE public.user_profiles SET display_name = 'Sindri (test)'
WHERE id = 'd7a2e562-fa4b-4f5a-b3d5-dab4f5098cc1' AND display_name IS DISTINCT FROM 'Sindri (test)';