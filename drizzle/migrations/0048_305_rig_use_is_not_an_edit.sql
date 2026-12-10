create or replace function public.rig_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.updated_at is not distinct from old.updated_at then
    -- using a rig (picked, flies written back) is not an edit of it: keep the edit time
    if (to_jsonb(new) - 'last_used_at' - 'last_flies' - 'last_flies_at' - 'updated_at')
       = (to_jsonb(old) - 'last_used_at' - 'last_flies' - 'last_flies_at' - 'updated_at') then
      return new;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger trg_angler_rigs_touch on public.angler_rigs;
create trigger trg_angler_rigs_touch before update on public.angler_rigs
  for each row execute function public.rig_touch_updated_at();

-- 305 checks (supabase/tests/305_rig_use_is_not_an_edit.sql); every test write is rolled back.
DO $tests$
DECLARE
  me uuid := '1590992b-b73b-409d-9062-88f7748ea7ff';
  l uuid := gen_random_uuid(); r uuid := gen_random_uuid();
  t0 timestamptz := '2026-01-01T10:00:00Z'; got timestamptz; used timestamptz;
BEGIN
  BEGIN
    INSERT INTO angler_lines (id, user_id, rod_weight, rod_length_ft, line_profile, name)
      VALUES (l, me, 2, 6, '305 test', '305 line');
    INSERT INTO angler_rigs (id, user_id, line_id, name, updated_at) VALUES (r, me, l, '305 rig', t0);

    UPDATE angler_rigs SET last_used_at = now() WHERE id = r;
    SELECT updated_at, last_used_at INTO got, used FROM angler_rigs WHERE id = r;
    IF got <> t0 OR used IS NULL THEN RAISE EXCEPTION '305: marking a rig used moved updated_at to %', got; END IF;

    UPDATE angler_rigs SET last_flies = '{"point":{"pattern":"Diawl Bach","size":12}}'::jsonb, last_flies_at = now() WHERE id = r;
    SELECT updated_at INTO got FROM angler_rigs WHERE id = r;
    IF got <> t0 THEN RAISE EXCEPTION '305: writing back flies moved updated_at to %', got; END IF;

    UPDATE angler_rigs SET name = '305 renamed' WHERE id = r;
    SELECT updated_at INTO got FROM angler_rigs WHERE id = r;
    IF got <= t0 THEN RAISE EXCEPTION '305: a rename did not move updated_at'; END IF;

    UPDATE angler_rigs SET name = '305 again', updated_at = '2026-02-02T02:02:02Z' WHERE id = r;
    SELECT updated_at INTO got FROM angler_rigs WHERE id = r;
    IF got <> '2026-02-02T02:02:02Z' THEN RAISE EXCEPTION '305: a sent updated_at was not kept (%)', got; END IF;

    UPDATE angler_rigs SET retired_at = now(), last_used_at = now() WHERE id = r;
    SELECT updated_at INTO got FROM angler_rigs WHERE id = r;
    IF got = '2026-02-02T02:02:02Z' THEN RAISE EXCEPTION '305: a retire with a use did not move updated_at'; END IF;

    IF (SELECT tgfoid::regproc::text FROM pg_trigger WHERE tgname = 'trg_angler_lines_touch') NOT LIKE '%touch_updated_at_if_unset' THEN
      RAISE EXCEPTION '305: angler_lines trigger changed';
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'ZZ305', MESSAGE = 'rollback';
  EXCEPTION WHEN SQLSTATE 'ZZ305' THEN NULL;
  END;
END
$tests$;