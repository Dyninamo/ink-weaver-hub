-- Read-only privilege assertions, executed through the migration tooling; no test rows retained.
DO $tests$
DECLARE role_name text; refused boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='advice_test_inputs' AND c.relrowsecurity)
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='advice_test_inputs') THEN
    RAISE EXCEPTION '330: RLS must be enabled with no policies';
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_table_privilege(role_name,'public.advice_test_inputs','SELECT') OR has_table_privilege(role_name,'public.advice_test_inputs','INSERT') THEN
      RAISE EXCEPTION '330: unexpected table grant for %', role_name;
    END IF;
    EXECUTE format('SET LOCAL ROLE %I',role_name);
    refused := false;
    BEGIN PERFORM 1 FROM public.advice_test_inputs; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
    IF NOT refused THEN RAISE EXCEPTION '330: select allowed for %',role_name; END IF;
    refused := false;
    BEGIN
      INSERT INTO public.advice_test_inputs(user_id) VALUES ('00000000-0000-0000-0000-000000000000');
    EXCEPTION WHEN insufficient_privilege THEN refused := true;
    END;
    IF NOT refused THEN RAISE EXCEPTION '330: insert allowed for %',role_name; END IF;
    RESET ROLE;
  END LOOP;
  IF NOT has_table_privilege('service_role','public.advice_test_inputs','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION '330: missing service grants'; END IF;
END
$tests$;
