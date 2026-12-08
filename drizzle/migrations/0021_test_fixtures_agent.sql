-- 273: each fixture belongs to one agent, so each can find and delete only its own.
ALTER TABLE public.test_fixtures ADD COLUMN IF NOT EXISTS agent text
  CHECK (agent IN ('claude', 'lovable'));
UPDATE public.test_fixtures SET agent = 'claude'
 WHERE id IN ('04730c73-2460-49a0-bb02-81a15642ef73', '1ada04f4-c2d6-46b6-8e3b-5c6ca01c04e5', 'TEST-TOUR');