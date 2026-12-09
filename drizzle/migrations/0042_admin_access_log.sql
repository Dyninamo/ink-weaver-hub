-- 293: every admin look at an angler's diary is logged here. Service role only; rows are never updated or deleted.
CREATE TABLE public.admin_access_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  admin_email text NOT NULL,
  angler_id   uuid NOT NULL,
  session_id  uuid,              -- NULL when the admin opened the angler's session list
  action      text NOT NULL CHECK (action IN ('list_anglers', 'list_sessions', 'open_session'))
);
REVOKE ALL ON public.admin_access_log FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_access_log FROM service_role;
GRANT SELECT, INSERT ON public.admin_access_log TO service_role;
ALTER TABLE public.admin_access_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX admin_access_log_angler_idx ON public.admin_access_log (angler_id, at DESC);
COMMENT ON TABLE public.admin_access_log IS '293: one row per successful admin-view-diary call (list_anglers rows carry the admin''s own id as angler_id). No policies; service role may only insert and read.';

DO $c$
BEGIN
  IF has_table_privilege('anon','public.admin_access_log','SELECT')
     OR has_table_privilege('authenticated','public.admin_access_log','SELECT')
     OR has_table_privilege('authenticated','public.admin_access_log','INSERT')
     OR has_table_privilege('service_role','public.admin_access_log','UPDATE')
     OR has_table_privilege('service_role','public.admin_access_log','DELETE')
     OR NOT has_table_privilege('service_role','public.admin_access_log','INSERT') THEN
    RAISE EXCEPTION '293: admin_access_log privileges';
  END IF;
END $c$;