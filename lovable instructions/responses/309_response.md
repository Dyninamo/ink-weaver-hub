# 309 — response (APPLIED)

**Date:** 2026-12-11. Commits: `7dd20ad` (Tasks 1 and 4), `7a0319d` (engine file), then this one.

## How the attachments arrived

Only the `.md` came with the prompt. `plan_engine.ts` was pasted into chat by Nick with `<`
written as `&lt;`; those were turned back to `<` and nothing else touched. **Please diff it
against master's `planEngine.ts`.** The cases and plan files came through the repo (`4c4c0c4`),
unchanged. `deno check` needed no change to the engine.

## Files changed

- `supabase/functions/_shared/plan_engine.ts` — master's, as received.
- `supabase/functions/_shared/plan_engine.test.ts` — new (Deno): 81 cases, plus a check that
  the buckets and default hours in `plan_venue.ts` equal the plan file's.
- `supabase/functions/_shared/plan_venue.ts` — new, pure: `parseFacts`, `buildPlanDoc`,
  `hasMeta`, `seasonStatus`, `closedUntilText`, `SEASON_BUCKETS`, `KIND_DEFAULTS`.
- `supabase/functions/_shared/advice_templates.ts` — three new kinds in `WATER_KIND_MAP`,
  `small_stream` in `RIVER_ARCHETYPES`, `buildReadText(daily, month, opts?)`, `planTextFiller`.
  The old five-bucket `seasonBucket` is unchanged.
- `supabase/functions/get-venue-advice/index.ts` — `PLAN_ENGINE_V6`, cache suffix `-e9`.
- `src/services/adviceService.ts`, `src/pages/Results.tsx` — the PWA shows the plan message,
  the rules line, row notes, and the label on two lines.
- `src/lib/prompt309.test.ts` — new, 9 tests.
- `supabase/functions/AGENTS.md`, `roadmap.md`.

## Migration `0054_309_venue_plan_facts_and_plan_meta.sql`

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

## What get-venue-advice does now (`PLAN_ENGINE_V6 = true`)

- Reads the venue's `venue_plan_facts` row in the existing `Promise.all`; JSON text parsed,
  `null` (or unreadable text) stays `null`. Position: the facts row's, else the venue's.
- Kind: `facts.kind`, else `waterKindFor(resolveArchetype(...))`.
- Reads all plan rows for that kind, the family fallback and `stillwater_small` with `meta`.
  - **Rows carry `meta`:** `dayPlan` for the date. A known kind never falls back; a kind with
    no rows at all falls back to `river_spate` (river water type) or `stillwater_small`.
  - **No `meta` (today's data):** the pre-309 rows (kind + five-bucket season, else
    `stillwater_small`), unchanged.
- New response fields: `plan_message`, `season_status {open, reopens}`, `rules_line`,
  `plan_kind`, `plan_season`, `fishable`. Engine rows add `from`, `to`, `fly_names`, `notes`.
- Season gate as specified, on the calendar date. Closed: `tactical_plan`,
  `fly_recommendations` and `venue_flies` are empty and `plan_message` is e.g.
  "Closed until 15 March". It applies with either plan format, as soon as facts exist.
- `rules_line` is returned as it is and added to the prose prompt as a rule not to contradict.
- Read of the day: eight buckets, on the engine's shifted month when the engine ran; the
  grayling sentence only when the facts' species include grayling.
- Tier 3 flies from `fly_water_type_monthly` (Task 4); `style` and `confidence` there are `null`.

## Done differently from the prompt

1. **`tactical_plan[].flies` stays the text** (the engine's `flies_text`); the catalogue names
   are in a new **`fly_names`** array. The phone and the PWA both print `flies` as a string, and
   the project rule is that response fields are only added, never changed.
2. **Read policy on `venue_plan_facts`** uses `can_see_venue_id(venue_id)` rather than `true`
   (project rule 296): test and provisional venues' facts are hidden from other readers.
3. **A closed water gets no paid prose**; `prose_note` carries the closed message, and the
   answer is cached.
4. **No position** (neither facts nor venue): no plan, `plan_message` says so, rather than
   guessing sun times.
5. **Task 4 sits behind `PLAN_ENGINE_V6`** too, so one constant rolls the prompt back.
6. **Season buckets and default hours are constants in `plan_venue.ts`**, not read from the
   plan file or a table (the table has no place for them). The Deno test fails if they drift
   from `plan_engine_plans.json`. If master changes either, this file must change too.
7. New read-text wording I had to choose: April "Spring, mean …", June "Early summer, …°C
   afternoon high.", September "Early autumn, …°C mean.", and without grayling the winter line
   is "Cold-water conditions. Slow-retrieve tactics on stillwaters."
8. `filterFliesForMonth` still uses the calendar month (engine_notes suggests the shifted one;
   the prompt did not ask).

## Tests

- `deno test --allow-read supabase/functions/_shared/plan_engine.test.ts`:
  **`plan engine: 81 / 81`**, 2 passed, 0 failed.
- Vitest: 238 / 238 pass (31 files), including the unchanged `adviceTemplates.test.ts`.
- `deno check get-venue-advice/index.ts` with the switch true and false: only the pre-existing
  `_shared/env.ts` TS4115.
- Deployed. One call with no sign-in to confirm the function starts: HTTP 401. No test login,
  no signed-in call, nothing else live.

## For Claude to probe

- A venue with no facts row yet (all of them today): old plan rows, new read text, tier 3
  from the catalogue, `season_status.open = true`, `rules_line = null`.
- After publishing `venue_plan_facts`: a closed date returns the three empty lists.
- After loading plans with `meta`: labels start `HH:MM - HH:MM\n`.

## Credits

Used by this prompt: about 8.7 across its three messages at the time of writing (3.3 + 1.6 + 3.8).
Remaining: 67.11.
