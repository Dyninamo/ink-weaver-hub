-- 272: when the user last changed this row (client time for the phone, server time for the PWA).
ALTER TABLE public.fishing_sessions ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.session_events   ADD COLUMN IF NOT EXISTS edited_at timestamptz;

-- 272: the user has dismissed the "last edit wins" warning (one setting for both apps).
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS hide_edit_sync_warning boolean NOT NULL DEFAULT false;

-- Task 1: stamp edited_at for a signed-in user's direct write that did not set it itself.
CREATE OR REPLACE FUNCTION public.diary_stamp_edited_at()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.edited_at IS NULL THEN NEW.edited_at := now(); END IF;
    ELSIF NEW.edited_at IS NOT DISTINCT FROM OLD.edited_at THEN
      NEW.edited_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.diary_stamp_edited_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_272_fishing_sessions_edited_at ON public.fishing_sessions;
CREATE TRIGGER trg_272_fishing_sessions_edited_at BEFORE INSERT OR UPDATE ON public.fishing_sessions
  FOR EACH ROW EXECUTE FUNCTION public.diary_stamp_edited_at();
DROP TRIGGER IF EXISTS trg_272_session_events_edited_at ON public.session_events;
CREATE TRIGGER trg_272_session_events_edited_at BEFORE INSERT OR UPDATE ON public.session_events
  FOR EACH ROW EXECUTE FUNCTION public.diary_stamp_edited_at();

-- Task 2: rows the user deleted, so an older upload cannot bring them back.
CREATE TABLE IF NOT EXISTS public.diary_tombstones (
  kind       text        NOT NULL CHECK (kind IN ('session', 'event')),
  id         uuid        NOT NULL,
  session_id uuid        NOT NULL,
  user_id    uuid        NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS diary_tombstones_user_deleted ON public.diary_tombstones (user_id, deleted_at);
REVOKE ALL ON public.diary_tombstones FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.diary_tombstones TO authenticated;
GRANT ALL ON public.diary_tombstones TO service_role;
ALTER TABLE public.diary_tombstones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "owner reads own diary_tombstones" ON public.diary_tombstones;
CREATE POLICY "owner reads own diary_tombstones" ON public.diary_tombstones
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.diary_tombstone_session()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  -- Sessions with no owner (passport returns) are loaded by master, not edited by a user.
  IF OLD.user_id IS NOT NULL THEN
    INSERT INTO diary_tombstones (kind, id, session_id, user_id, deleted_at)
    VALUES ('session', OLD.id, OLD.id, OLD.user_id, now())
    ON CONFLICT (kind, id) DO UPDATE
      SET deleted_at = excluded.deleted_at, user_id = excluded.user_id, session_id = excluded.session_id;
  END IF;
  RETURN OLD;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.diary_tombstone_session() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.diary_tombstone_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE v_user uuid;
BEGIN
  -- No session row = removed by the session's cascade; the session tombstone covers it.
  SELECT user_id INTO v_user FROM fishing_sessions WHERE id = OLD.session_id;
  IF FOUND AND v_user IS NOT NULL THEN
    INSERT INTO diary_tombstones (kind, id, session_id, user_id, deleted_at)
    VALUES ('event', OLD.id, OLD.session_id, v_user, now())
    ON CONFLICT (kind, id) DO UPDATE
      SET deleted_at = excluded.deleted_at, user_id = excluded.user_id, session_id = excluded.session_id;
  END IF;
  RETURN OLD;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.diary_tombstone_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_272_fishing_sessions_tombstone ON public.fishing_sessions;
CREATE TRIGGER trg_272_fishing_sessions_tombstone AFTER DELETE ON public.fishing_sessions
  FOR EACH ROW EXECUTE FUNCTION public.diary_tombstone_session();
DROP TRIGGER IF EXISTS trg_272_session_events_tombstone ON public.session_events;
CREATE TRIGGER trg_272_session_events_tombstone AFTER DELETE ON public.session_events
  FOR EACH ROW EXECUTE FUNCTION public.diary_tombstone_event();

-- Task 3: shared preparation of uploaded rows: give a row with no id one (as the
-- column default did), and store a clock more than 5 minutes ahead as now().
CREATE OR REPLACE FUNCTION public._diary_upload_prepare(p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE v_out jsonb;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'rows must be a JSON array';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE jsonb_typeof(r) <> 'object') THEN
    RAISE EXCEPTION 'every row must be an object';
  END IF;
  SELECT coalesce(jsonb_agg(
           r
           || CASE WHEN NOT (r ? 'id') OR jsonb_typeof(r -> 'id') = 'null'
                   THEN jsonb_build_object('id', gen_random_uuid()) ELSE '{}'::jsonb END
           || CASE WHEN jsonb_typeof(r -> 'edited_at') = 'string'
                   THEN CASE WHEN (r ->> 'edited_at')::timestamptz > now() + interval '5 minutes'
                             THEN jsonb_build_object('edited_at', now()) ELSE '{}'::jsonb END
                   ELSE '{}'::jsonb END
           ORDER BY ord), '[]'::jsonb)
    INTO v_out
    FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(r, ord);
  RETURN v_out;
END $fn$;
REVOKE EXECUTE ON FUNCTION public._diary_upload_prepare(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._diary_upload_prepare(jsonb) TO service_role;

-- Task 3: sessions. The comparison and the write are one statement per key set.
CREATE OR REPLACE FUNCTION public.diary_upload_sessions(p_rows jsonb, p_user uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  v_keys text[]; v_bad text; v_cols text; v_set text; v_conflict text;
  v_ids uuid[]; v_written uuid[] := '{}'; v_skipped jsonb;
BEGIN
  p_rows := _diary_upload_prepare(p_rows);
  FOR v_keys IN
    SELECT DISTINCT ARRAY(SELECT k FROM jsonb_object_keys(r) k ORDER BY k) FROM jsonb_array_elements(p_rows) r
  LOOP
    SELECT string_agg(k, ', ') INTO v_bad FROM unnest(v_keys) k
     WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = 'fishing_sessions'
                          AND c.column_name = k AND c.is_generated = 'NEVER');
    IF v_bad IS NOT NULL THEN
      RAISE EXCEPTION 'fishing_sessions has no column(s) %', v_bad USING ERRCODE = '42703';
    END IF;
    SELECT string_agg(quote_ident(k), ', '),
           string_agg(format('%1$I = excluded.%1$I', k), ', ') FILTER (WHERE k <> 'id')
      INTO v_cols, v_set FROM unnest(v_keys) k;
    v_conflict := CASE WHEN v_set IS NULL THEN 'DO NOTHING' ELSE format(
      'DO UPDATE SET %s WHERE (t.edited_at IS NULL OR (excluded.edited_at IS NOT NULL AND excluded.edited_at > t.edited_at)) AND ($3 IS NULL OR t.user_id = $3)',
      v_set) END;
    EXECUTE format($q$
      WITH src AS (
        SELECT (jsonb_populate_record(null::public.fishing_sessions, r)).*
          FROM jsonb_array_elements($1) r
         WHERE ARRAY(SELECT k FROM jsonb_object_keys(r) k ORDER BY k) = $2
      ), w AS (
        INSERT INTO public.fishing_sessions AS t (%1$s)
        SELECT %1$s FROM src s
         WHERE NOT (
           NOT EXISTS (SELECT 1 FROM public.fishing_sessions f WHERE f.id = s.id)
           AND EXISTS (SELECT 1 FROM public.diary_tombstones d
                        WHERE d.kind = 'session' AND d.id = s.id
                          AND (s.edited_at IS NULL OR s.edited_at <= d.deleted_at)))
        ON CONFLICT (id) %2$s
        RETURNING t.id
      ), d AS (
        DELETE FROM public.diary_tombstones x USING w WHERE x.kind = 'session' AND x.id = w.id RETURNING 1
      )
      SELECT coalesce(array_agg(id), '{}') FROM w
    $q$, v_cols, v_conflict) INTO v_ids USING p_rows, v_keys, p_user;
    v_written := v_written || v_ids;
  END LOOP;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'reason',
           CASE WHEN EXISTS (SELECT 1 FROM fishing_sessions f WHERE f.id = x.id) THEN 'stale' ELSE 'deleted' END)), '[]'::jsonb)
    INTO v_skipped
    FROM (SELECT (r ->> 'id')::uuid AS id FROM jsonb_array_elements(p_rows) r) x
   WHERE x.id <> ALL (v_written);
  RETURN jsonb_build_object('written', cardinality(v_written), 'skipped', v_skipped);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.diary_upload_sessions(jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.diary_upload_sessions(jsonb, uuid) TO service_role;

-- Task 3: events.
CREATE OR REPLACE FUNCTION public.diary_upload_events(p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  v_keys text[]; v_bad text; v_cols text; v_set text; v_conflict text;
  v_ids uuid[]; v_written uuid[] := '{}'; v_skipped jsonb;
BEGIN
  p_rows := _diary_upload_prepare(p_rows);
  FOR v_keys IN
    SELECT DISTINCT ARRAY(SELECT k FROM jsonb_object_keys(r) k ORDER BY k) FROM jsonb_array_elements(p_rows) r
  LOOP
    SELECT string_agg(k, ', ') INTO v_bad FROM unnest(v_keys) k
     WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = 'session_events'
                          AND c.column_name = k AND c.is_generated = 'NEVER');
    IF v_bad IS NOT NULL THEN
      RAISE EXCEPTION 'session_events has no column(s) %', v_bad USING ERRCODE = '42703';
    END IF;
    SELECT string_agg(quote_ident(k), ', '),
           string_agg(format('%1$I = excluded.%1$I', k), ', ') FILTER (WHERE k <> 'id')
      INTO v_cols, v_set FROM unnest(v_keys) k;
    v_conflict := CASE WHEN v_set IS NULL THEN 'DO NOTHING' ELSE format(
      'DO UPDATE SET %s WHERE t.edited_at IS NULL OR (excluded.edited_at IS NOT NULL AND excluded.edited_at > t.edited_at)',
      v_set) END;
    EXECUTE format($q$
      WITH src AS (
        SELECT (jsonb_populate_record(null::public.session_events, r)).*
          FROM jsonb_array_elements($1) r
         WHERE ARRAY(SELECT k FROM jsonb_object_keys(r) k ORDER BY k) = $2
      ), w AS (
        INSERT INTO public.session_events AS t (%1$s)
        SELECT %1$s FROM src s
         WHERE NOT (
           NOT EXISTS (SELECT 1 FROM public.session_events e WHERE e.id = s.id)
           AND (
             EXISTS (SELECT 1 FROM public.diary_tombstones d
                      WHERE d.kind = 'event' AND d.id = s.id
                        AND (s.edited_at IS NULL OR s.edited_at <= d.deleted_at))
             OR (NOT EXISTS (SELECT 1 FROM public.fishing_sessions f WHERE f.id = s.session_id)
                 AND EXISTS (SELECT 1 FROM public.diary_tombstones d
                              WHERE d.kind = 'session' AND d.id = s.session_id))))
        ON CONFLICT (id) %2$s
        RETURNING t.id
      ), d AS (
        DELETE FROM public.diary_tombstones x USING w WHERE x.kind = 'event' AND x.id = w.id RETURNING 1
      )
      SELECT coalesce(array_agg(id), '{}') FROM w
    $q$, v_cols, v_conflict) INTO v_ids USING p_rows, v_keys;
    v_written := v_written || v_ids;
  END LOOP;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'reason',
           CASE WHEN EXISTS (SELECT 1 FROM session_events e WHERE e.id = x.id) THEN 'stale'
                WHEN x.session_id IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM fishing_sessions f WHERE f.id = x.session_id)
                 AND EXISTS (SELECT 1 FROM diary_tombstones d WHERE d.kind = 'session' AND d.id = x.session_id)
                  THEN 'session_deleted'
                ELSE 'deleted' END)), '[]'::jsonb)
    INTO v_skipped
    FROM (SELECT (r ->> 'id')::uuid AS id, (r ->> 'session_id')::uuid AS session_id
            FROM jsonb_array_elements(p_rows) r) x
   WHERE x.id <> ALL (v_written);
  RETURN jsonb_build_object('written', cardinality(v_written), 'skipped', v_skipped);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.diary_upload_events(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.diary_upload_events(jsonb) TO service_role;