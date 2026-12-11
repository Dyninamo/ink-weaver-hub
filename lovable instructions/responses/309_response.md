# 309 — response (PART APPLIED: Tasks 1 and 4 done, Tasks 2 and 3 held)

**Date:** 2026-12-11

## Held, and why

The three attached files (`plan_engine.ts`, `plan_engine_cases.json`, `plan_engine_plans.json`)
did not arrive with the prompt; only the `.md` did. Tasks 2 and 3 (the engine, its 81-case
test, the season gate, the rules line, the eight-bucket read text and the three new water
kinds) all depend on them and are **not done**. Nick has been asked to upload them.

## Update, 08:40 UTC — engine file received

`supabase/functions/_shared/plan_engine.ts` is saved from the text Nick pasted into chat.
The paste arrived with `<` written as `&lt;`; those were turned back into `<` and nothing
else was touched. `deno check` passes with no change needed. **Please diff it against
master's `planEngine.ts`** (a chat paste can lose trailing spaces). It is not yet used by
`get-venue-advice`: the cases file and the plan file are still missing, so the 81-case test
and Task 3 remain held.

## Done

### Task 1 — migration `0054_309_venue_plan_facts_and_plan_meta.sql`

```sql
CREATE TABLE public.venue_plan_facts (
  venue_id text PRIMARY KEY, kind text, latitude double precision, longitude double precision,
  altitude_ft double precision, opens text, closes text, species text, seasons text,
  method_bans text, single_fly integer, boats integer, rules_line text, flags text, built_at text);
REVOKE ALL ON public.venue_plan_facts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.venue_plan_facts TO anon, authenticated;
GRANT ALL ON public.venue_plan_facts TO service_role;
ALTER TABLE public.venue_plan_facts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Plan facts of venues the reader can see" ON public.venue_plan_facts
  FOR SELECT TO anon, authenticated
  USING ((select true) AND public.can_see_venue_id(venue_id));
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_plan_facts') ON CONFLICT DO NOTHING;
ALTER TABLE public.advice_tactical_plans ADD COLUMN IF NOT EXISTS meta text;
ALTER TABLE public.species_hatch_calendar ADD COLUMN IF NOT EXISTS latitude_band text;
ALTER TABLE public.species_hatch_calendar ADD COLUMN IF NOT EXISTS evidence text;
```

### Task 4 — `get-venue-advice/index.ts` (deployed)

- New switch `PLAN_ENGINE_V6 = true`. Tier 3 now reads `fly_water_type_monthly`
  (`pattern_name, suitability`; water type and month; `main`/`secondary`; `main` first, then
  by name; limit 10), `fly_name = pattern_name`, `source: 'water-type-monthly'`. `style` and
  `confidence` on those rows are now `null`. `confidenceTier` rule unchanged.
- `wt_monthly_fly_advice` is left in place; it is read only when the switch is false.
- Cache key gains `-e9`, so no pre-309 cached answer is served.

## Done differently from the prompt

1. **Read policy on `venue_plan_facts`** uses `can_see_venue_id(venue_id)` rather than a
   plain `true`, as the project rule for tables that return venue rows requires (296): test
   and provisional venues' facts are hidden from other readers. Listed venues read as public.
   No `guard_unlisted_venue_id` trigger was added, so master can publish any row.
2. **Task 4 sits behind `PLAN_ENGINE_V6`** (the prompt named no switch for it) so one constant
   rolls the whole prompt back.
3. **`sync_register`** was not called for `venue_plan_facts`; the table is only on the allowed
   list, as asked.

## Tests

- Vitest: 229 / 229 pass. `deno check get-venue-advice/index.ts`: the one pre-existing error
  (`_shared/env.ts`, TS4115), nothing new.
- **`plan_engine.test.ts`: not written, 0/81 run** — the engine and case files are missing.
- No live calls, no test logins.

## Credits

Used by this prompt: about 3.0 at the time of writing (not final; Tasks 2 and 3 still to do).
Remaining: 72.81.
