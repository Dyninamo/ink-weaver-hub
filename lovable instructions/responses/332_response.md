# 332 response

Applied: admins pass every `consume_ai_quota` daily limit, and every allowed admin call increments usage. Non-admin behavior, signature, boolean return, SECURITY DEFINER/search_path and service-role-only grants are unchanged.

Migration: `drizzle/migrations/0069_332_admin_quota_bypass.sql`. SQL, including rollback-only regressions:

```sql
CREATE OR REPLACE FUNCTION public.consume_ai_quota(p_user uuid, p_function text, p_limit integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_calls integer; v_admin boolean := false;
begin
  -- 332 (Nick 2026-12-30): admins (app_admins) are never refused; still counted.
  begin
    select exists (
      select 1 from auth.users u join public.app_admins a on a.email = lower(u.email)
      where u.id = p_user and nullif(u.email, '') is not null
    ) into v_admin;
  exception when others then v_admin := false;
  end;
  insert into ai_usage_daily (user_id, function_name, day, calls)
  values (p_user, p_function, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, function_name, day)
  do update set calls = ai_usage_daily.calls + 1
     where v_admin or ai_usage_daily.calls < p_limit
  returning calls into v_calls;
  return coalesce(v_admin, false) or v_calls is not null;
end $function$;
REVOKE EXECUTE ON FUNCTION public.consume_ai_quota(uuid,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(uuid,text,integer) TO service_role;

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
```

Tests: existing admin already over its limit returns true and counter 2 → 3; existing non-admin fixture over its limit returns false and stays at 2. All regression writes deliberately rolled back; verified zero `__332_regression__` rows. Tests retained at `supabase/tests/332_admin_quota.sql`. App unit tests: 426/426; shared/advice server tests: 292/292 (run together with 333); typecheck clean. No test-login or live advice requests.

Difference: the first migration attempt rolled back completely because the test fixture reference used a nonexistent `user_id`; corrected to the existing `kind='user'` / `id` structure and applied successfully. No edge-function quota changes. Independent review found one high safety issue in 333: flood/hot-river stops could still produce contradictory paid prose. Fixed by skipping prose and quota for those stops; a new deployed-branch regression verifies it and normal warning-day prose. No remaining reported findings.

Credits this prompt used: not separately visible; 332 and 333 share one chat request (7.60 credits recorded so far at 19:20 UTC, not final).
Credits remaining on the account: 60.68 at the same check (may change before completion).
