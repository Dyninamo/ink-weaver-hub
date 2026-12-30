-- Run through privileged migrations; deliberately rolls back all test usage.
DO $tests$
DECLARE admin_id uuid; ordinary_id uuid; n integer;
BEGIN
  SELECT u.id INTO admin_id FROM auth.users u JOIN public.app_admins a ON a.email=lower(u.email) LIMIT 1;
  SELECT u.id INTO ordinary_id FROM auth.users u JOIN public.test_fixtures t ON t.kind='user' AND t.id=u.id::text
    WHERE NOT EXISTS (SELECT 1 FROM public.app_admins a WHERE a.email=lower(u.email)) LIMIT 1;
  IF admin_id IS NULL OR ordinary_id IS NULL THEN RAISE EXCEPTION '332: existing admin and non-admin fixture required'; END IF;
  BEGIN
    INSERT INTO public.ai_usage_daily(user_id,function_name,day,calls) VALUES
      (admin_id,'__332_regression__',(now() at time zone 'utc')::date,2),
      (ordinary_id,'__332_regression__',(now() at time zone 'utc')::date,2);
    IF NOT public.consume_ai_quota(admin_id,'__332_regression__',1) THEN RAISE EXCEPTION '332: admin refused'; END IF;
    SELECT calls INTO n FROM public.ai_usage_daily WHERE user_id=admin_id AND function_name='__332_regression__' AND day=(now() at time zone 'utc')::date;
    IF n <> 3 THEN RAISE EXCEPTION '332: admin usage not counted'; END IF;
    IF public.consume_ai_quota(ordinary_id,'__332_regression__',1) THEN RAISE EXCEPTION '332: non-admin allowed over limit'; END IF;
    SELECT calls INTO n FROM public.ai_usage_daily WHERE user_id=ordinary_id AND function_name='__332_regression__' AND day=(now() at time zone 'utc')::date;
    IF n <> 2 THEN RAISE EXCEPTION '332: non-admin counter changed'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX332', MESSAGE='rollback test writes';
  EXCEPTION WHEN SQLSTATE 'ZX332' THEN NULL;
  END;
END $tests$;