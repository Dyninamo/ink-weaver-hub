# 309 — Day plans by the sun, season gate and venue rules in get-venue-advice

**Date:** 2026-12-11
**Status:** drafted, **not sent**.
**Origin:** the advice audit of 2026-12-10 (`docs/ADVICE_AUDIT_2026-12.md`, 36 venues, none rated good). Master has
fixed the data; this prompt is the engine side of root causes 1 (no season gate), 3 (venue hours and rules ignored),
6 (five season buckets and fixed clock slots) and 7 (`wt_monthly_fly_advice` served as fly advice).
`NEXT_BATCH.md` items 1, 2, 3, 4 and 8.
**Not in this prompt:** the MET Norway forecast, account deletion and the rod_index leftovers (NEXT_BATCH 5–7, next
prompt). A Supabase `venue_rules` table (item 8) is **not** needed any more: master now derives everything the
engine reads into one table, `venue_plan_facts` (Task 1), so venue_rules stays on master. No reader of
`species_hatch_calendar` changes: nothing in get-venue-advice reads it.

**Credits are short: one pass.** No live testing with a test login; Claude probes the live site afterwards.
Unit tests only.

**Files attached** (put them where shown):
- `supabase/functions/_shared/plan_engine.ts` ← master `FishingDiary/src/lib/planEngine.ts` (the engine, finished:
  no imports, runs in Deno as is; it already passes all 81 cases in the phone's test suite). **Copy it unchanged.**
- `supabase/functions/_shared/plan_engine_cases.json` ← master `config/plan_engine_cases.json` (81 cases)
- `supabase/functions/_shared/plan_engine_plans.json` ← master `data/advice/fixes_20261210/plans/tactical_plans_proposed.json`
  (the plan file the cases were made from; its `engine_notes` explain every rule)

## Task 1 — tables (additive only)

1. **New table `public.venue_plan_facts`**, primary key `venue_id`:
   `venue_id text`, `kind text`, `latitude double precision`, `longitude double precision`,
   `altitude_ft double precision`, `opens text`, `closes text`, `species text`, `seasons text`, `method_bans text`,
   `single_fly integer`, `boats integer`, `rules_line text`, `flags text`, `built_at text`.
   `opens`, `closes`, `species`, `seasons`, `method_bans` and `flags` hold JSON as text (master writes them that way).
   RLS on, one SELECT policy for `anon` and `authenticated` (public fishery facts, no personal data); writes by
   service role only. Add `venue_plan_facts` to `public.sync_allowed_tables` so `publish-table` accepts it.
2. **`public.advice_tactical_plans`: add `meta text`** (nullable). JSON per plan row: window, flies, requires,
   optional, team, sources.
3. **`public.species_hatch_calendar`: add `latitude_band text` and `evidence text`** (nullable). Nothing reads them
   yet; master needs them to publish the rebuilt calendar.

## Task 2 — the plan engine: `_shared/plan_engine.ts` (attached, copy unchanged)

The file is finished and tested; do not rewrite it. It exports `dayPlan(doc, facts, date)` returning
`{kind, effective_date, season, fishable: [from, to], rows: [...], message}`, plus `seasonBucket`, `sunAnchors`
and the other helpers. If Deno's type check objects to something, fix only that, and say what in the response.

Add `_shared/plan_engine.test.ts` (Deno test, like `venue_name.test.ts` with its cases file): for every case in
`plan_engine_cases.json`, `dayPlan(plans, case.facts, case.date)` must deep-equal `case.expect`, with `plans`
from `plan_engine_plans.json`. **Expected: 81/81.**

## Task 3 — get-venue-advice uses it

In `get-venue-advice/index.ts` (the `ADVICE_V3` block, around line 625), behind a new switch `PLAN_ENGINE_V6`
(default on, as `ADVICE_V3`):

1. Read the venue's `venue_plan_facts` row (one row by `venue_id`, in the existing `Promise.all`). Facts for the
   engine: parse the JSON text columns; `null` stays `null` (= unknown).
2. Kind: `facts.kind` when present, else today's `waterKindFor(resolveArchetype(...))`.
3. Read the plan rows for that kind **with `meta`**. If they carry `meta` (the new format), build the plan with
   `dayPlan` for the requested date and the venue's facts, and return:
   - `tactical_plan`: the rows, with `label` as given (it already starts with `HH:MM - HH:MM` and a newline), plus
     `notes` (array) and `flies` (array, the catalogue names to link); the `{cardinal}`, `{wind_max}` and `{cloud}`
     substitution stays as today;
   - `plan_message`: the engine's `message` (e.g. "No plan for this date: closed, or nothing in season here");
   - no fallback to `stillwater_small` when the kind is known: an empty plan is the right answer on a closed day.
     Only an unknown kind falls back, to `river_spate` for a river water type, else `stillwater_small`.
   If the rows have no `meta` (master has not loaded the new plans yet), keep today's path unchanged. **Both data
   formats must work**, because master switches the plans only after this prompt is live.
4. **Season gate** (root cause 1): `season_status: {open: boolean, reopens: 'MM-DD' | null}`. Closed when the
   facts give at least one season for `brown_trout`, `rainbow_trout` or `grayling`, and the calendar date is inside
   none of them; `reopens` = the earliest season start after the date. When closed, return no `tactical_plan` rows,
   no `fly_recommendations` and no `venue_flies`, and say "Closed until <date>" where the plan would be.
5. **Rules line** (root cause 3): return `rules_line` from the facts row as it is (e.g. "Up to 3 flies; barbless
   hooks; no boobies"), and add it to the prose prompt as a rule the prose must not contradict.
6. `buildReadText` (engine_notes.season_buckets.read_text): use the eight buckets from the plan file, and drop the
   "Grayling focus on rivers" sentence unless the facts' `species` includes `grayling`.
7. `_shared/advice_templates.ts`: add `stocked_loch`, `upland_reservoir` (stillwater) and `small_stream` (river,
   add to `RIVER_ARCHETYPES`) to `WATER_KIND_MAP`, mapped as in the plan file's `water_kind_map`.

## Task 4 — stop serving wt_monthly_fly_advice (root cause 7)

Tier 3 of the fly recommendations (around line 424 and line 567) reads `wt_monthly_fly_advice`. Read
`fly_water_type_monthly` instead: `pattern_name, suitability` where `water_type_id` and `month` match and
`suitability in ('main','secondary')`, ordered `main` first then by `pattern_name`, limit 10; `fly_name` =
`pattern_name`, `source: 'water-type-monthly'`. `confidenceTier` keeps its rule (3 or more rows). Leave the
`wt_monthly_fly_advice` table in place (no drop).

## Verification (unit tests only; Claude probes live)

- `plan_engine.test.ts`: 81/81 cases deep-equal.
- Existing tests in `supabase/functions` and `src/lib/adviceTemplates.test.ts` still pass (update the
  `seasonBucket` expectations only if you change that function's export; the old five-bucket function can stay for
  the old path).
- No live calls, no test logins.

## Response

Write `lovable instructions/responses/309_response.md`, kept short: files changed, the migration SQL, test results
(with the 81/81 line), and anything done differently from this prompt.

**Credits:** end the response with two lines: the credits this prompt used, and the credits remaining on the account
("not visible" if you cannot see them).
