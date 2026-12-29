# 315 — Applied

- Changed `_shared/advice_templates.ts`, `_shared/plan_venue.ts`, `_shared/fly_lists.ts`, `_shared/fly_lists.test.ts`, `get-venue-advice/index.ts`, and `get-river-conditions/index.ts`.
- Added `_shared/read_text.test.ts`, `_shared/closed_days.test.ts`, `get-river-conditions/bands.ts`, `src/lib/riverBands.test.ts`, and `src/lib/prompt315.test.ts` (exercises production closed/thin-answer, report-tier and prose-note blocks).
- Applied `drizzle/migrations/0059_315_gauge_bands_and_closed_days.sql`; generated schema types updated. Deployed both edited services; both retain `requireUser`. No changes under `src/components/` or to `ask-ghillie`.

## Migration SQL

```sql
CREATE TABLE public.gauge_bands (
  station_id text PRIMARY KEY,
  parameter text NOT NULL CHECK (parameter IN ('flow_m3s', 'level_m')),
  p25 real, p75 real, p90 real, p97 real, days integer, from_date date, to_date date,
  half_life_days real, built_at timestamptz);
REVOKE ALL ON public.gauge_bands FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.gauge_bands TO anon, authenticated;
GRANT ALL ON public.gauge_bands TO service_role;
ALTER TABLE public.gauge_bands ENABLE ROW LEVEL SECURITY;
CREATE POLICY gauge_bands_read ON public.gauge_bands FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('gauge_bands'), ('venue_slices') ON CONFLICT DO NOTHING;
ALTER TABLE public.venue_plan_facts ADD COLUMN IF NOT EXISTS closed_days jsonb;
```

## Tests

- `deno test --allow-read supabase/functions/_shared/`: 36 tests passed, including all 81 master plan cases, 8 read-text cases and 13 closed-day cases. Plan test unchanged.
- `bun run test --maxWorkers=2`: 299/299 passed, including unchanged reading-date and legacy advice-template tests.
- Latest platform build: OK. Independent review: no critical/high findings.
- Additional `deno check` of both entrypoints reports existing errors in `_shared/env.ts` (Error.name override) and river station ranking (inferred `_dist`-only row type). Those unrelated lines were left unchanged; entrypoint Deno typecheck is not clean.
- No browser, signed-in or live request tests, as requested. Master must publish gauge bands and closed-day data, register venue_slices deletes, and probe live. Card changes belong to 317.

## Done differently

All four master JSON files were already present at the requested paths and were left unchanged; the supplied plan file passes all 81 cases. Grants/revocation precede RLS setup, with access equivalent to the requested SQL and immediate revocation of default privileges. Added six production-block regression checks. No plan engine edits, new functions, AI-call changes or auth changes.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
