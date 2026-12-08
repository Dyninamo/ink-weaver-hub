-- Run with a privileged database session via Lovable migration tooling.
-- 280 checks: a private SQLSTATE rolls back every test write.
DO $tests$
DECLARE
  other uuid := '04730c73-2460-49a0-bb02-81a15642ef73';  -- a Claude test login (fixture user); its row is rolled back
  me    uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';  -- the Lovable test login (fixture user)
  l_other uuid := gen_random_uuid(); l_me uuid := gen_random_uuid(); r_other uuid := gen_random_uuid();
  n bigint; refused boolean;
BEGIN
  IF has_function_privilege('anon','public.apply_rod_tree(uuid,jsonb,boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.apply_rod_tree(uuid,jsonb,boolean)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.apply_rod_tree(uuid,jsonb,boolean)','EXECUTE')
     OR has_table_privilege('anon','public.angler_lines','SELECT')
     OR has_table_privilege('anon','public.angler_rigs','SELECT')
     OR has_table_privilege('anon','public.rod_tree_migration','SELECT')
     OR has_table_privilege('anon','public.rod_tree_migration_log','SELECT')
     OR has_table_privilege('authenticated','public.rod_tree_migration_log','SELECT') THEN
    RAISE EXCEPTION '280: privileges';
  END IF;

  BEGIN
    INSERT INTO angler_lines (id, user_id, rod_weight, rod_length_ft, line_profile, name) VALUES
      (l_other, other, 7, 10, 'Floating', '280 other'), (l_me, me, 7, 10, 'Floating', '280 mine');
    INSERT INTO angler_rigs (id, user_id, line_id, name) VALUES (r_other, other, l_other, '280 other rig');

    -- apply_rod_tree refuses ids that belong to someone else
    refused := false;
    BEGIN
      PERFORM apply_rod_tree(me, jsonb_build_object('lines', jsonb_build_array(
        jsonb_build_object('id', l_other, 'rod_weight', 7, 'rod_length_ft', 10, 'line_profile', 'Sink', 'name', 'x'))), false);
    EXCEPTION WHEN raise_exception THEN refused := sqlerrm LIKE '%belongs to another user%';
    END;
    IF NOT refused THEN RAISE EXCEPTION '280: apply_rod_tree took another user''s line id'; END IF;
    refused := false;
    BEGIN
      PERFORM apply_rod_tree(me, jsonb_build_object('rigs', jsonb_build_array(
        jsonb_build_object('id', gen_random_uuid(), 'line_id', l_other, 'name', 'x', 'fly_count', 1))), false);
    EXCEPTION WHEN raise_exception THEN refused := sqlerrm LIKE '%not this user%';
    END;
    IF NOT refused THEN RAISE EXCEPTION '280: apply_rod_tree hung a rig on another user''s line'; END IF;

    -- as the signed-in Lovable test login
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', me, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO n FROM angler_lines;
    IF n <> 1 THEN RAISE EXCEPTION '280: signed-in user sees % lines, expected 1 (own)', n; END IF;
    SELECT count(*) INTO n FROM angler_rigs;
    IF n <> 0 THEN RAISE EXCEPTION '280: signed-in user sees % rigs, expected 0', n; END IF;
    refused := false;
    BEGIN
      INSERT INTO angler_rigs (user_id, line_id, name) VALUES (me, l_other, '280 intruder');
    EXCEPTION WHEN insufficient_privilege THEN refused := true;
    END;
    IF NOT refused THEN RAISE EXCEPTION '280: rig inserted on another user''s line'; END IF;
    UPDATE angler_lines SET name = 'hijacked' WHERE id = l_other;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 0 THEN RAISE EXCEPTION '280: updated another user''s line'; END IF;
    DELETE FROM angler_rigs WHERE id = r_other;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 0 THEN RAISE EXCEPTION '280: deleted another user''s rig'; END IF;
    RESET ROLE;

    RAISE EXCEPTION USING ERRCODE = 'Z0280', MESSAGE = '280 checks passed; rolling back test rows';
  EXCEPTION WHEN SQLSTATE 'Z0280' THEN
    NULL;
  END;

  IF EXISTS (SELECT 1 FROM angler_lines WHERE id IN (l_other, l_me)) THEN
    RAISE EXCEPTION '280: test rows were not rolled back';
  END IF;
END
$tests$;