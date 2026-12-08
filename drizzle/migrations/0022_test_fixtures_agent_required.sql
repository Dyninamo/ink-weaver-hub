-- 273: every fixture now has an agent.
ALTER TABLE public.test_fixtures ALTER COLUMN agent SET NOT NULL;