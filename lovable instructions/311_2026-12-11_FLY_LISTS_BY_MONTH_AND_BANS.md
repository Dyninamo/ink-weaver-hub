# 311 — Fly lists in month order, without banned flies

**Date:** 2026-12-11
**Status:** drafted, **not sent**.
**Origin:**
- Nick, 2026-12-11: "Yes", to drafting the next fixes from the advice re-audit (`docs/ADVICE_REAUDIT_2026-12-11.md`, rows 3, 7 and 10).
- **Top catalogue flies come out in alphabetical order.** With 79–101 "main" flies per water type and month, `get-venue-advice` orders by grade and then by name. An angler sees "Agile Darter Nymph, Apache Lure, App's Bloodworm...", and an app-store reviewer would notice on the first venue they open.
- **`venue_flies` ignores the month and the fishery's rules.** It shows Mayfly and Daddy Long Legs leading the Test in April, and Booby at a water that bans boobies.
- **Plan notes showed method codes** such as "Not allowed here: tandem_lure".
- **Master side done:**
  - the table `fly_month_rank` is built weekly;
  - 275 catalogue grades corrected and published;
  - the phone already uses the same rules (`src/lib/flyLists.ts`, 863 tests).

**Not in this prompt:**
- 310 (MET Norway, account deletion): separate; the two prompts do not depend on each other in either order.
- Weather rules filtered by venue facts: re-audit row 6, a later prompt.
- Dated closing times: re-audit row 8, which needs master work first.

**Credits are short: one pass.** No live testing with a test login; Claude probes the live site afterwards. Unit tests only.

**Files attached (already in the repo, pushed by master; do not ask for them):**
- `supabase/functions/_shared/fly_lists.ts`: **new**. Finished and has no imports. **Use it unchanged.**
- `supabase/functions/_shared/plan_engine.ts` and `_shared/plan_engine_cases.json`: **updated** on master today.
  - Change: notes in words, each "check …" note once per day, and no "check opening hours" on rivers.
  - The 81 cases are regenerated, and only the notes differ.
  - The files are already in place; **do not edit them**. `plan_engine.test.ts` must still pass all 81.

## Task 1 — Migration (additive)

```sql
CREATE TABLE public.fly_month_rank (
  water_type_id integer NOT NULL,
  month integer NOT NULL,
  pattern_name text NOT NULL,
  rank integer NOT NULL,
  suitability text NOT NULL,
  in_plan integer NOT NULL,
  ban_classes text,
  PRIMARY KEY (water_type_id, month, pattern_name)
);
REVOKE ALL ON public.fly_month_rank FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fly_month_rank TO anon, authenticated;
GRANT ALL ON public.fly_month_rank TO service_role;
ALTER TABLE public.fly_month_rank ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Fly order is catalogue data" ON public.fly_month_rank
  FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('fly_month_rank') ON CONFLICT DO NOTHING;
```

Master fills the table through `publish-table` once this is live, about 15,400 rows. `ban_classes` is a JSON list stored as text, for example `["buoyant_lure","nymph"]`, the same way 309 stores `method_bans`.

## Task 2 — `get-venue-advice`

Behind a new switch `FLY_LISTS_V7 = true`. With it off, today's behaviour is unchanged.

1. **One more read in the parallel fetch:**
   ```ts
   sb.from('fly_month_rank')
     .select('pattern_name, rank, ban_classes')
     .eq('water_type_id', waterTypeId).eq('month', month)
     .order('rank').limit(400)
   ```
   Also read the catalogue's names and aliases for `catalogueIndex`: `sb.from('flies').select('name, aliases')`. Keep it in module scope after the first call, because it changes weekly at most.
2. **Tier 3 of `fly_recommendations`:** the 309 `fly_water_type_monthly` query is replaced by `rankedCatalogueFlies(rankRows, bans, 10)`. `bans` is the venue's `method_bans` as `parseFacts` gives it (`null` = unknown, so nothing is struck).
3. **The final `fly_recommendations`:** all tiers, after the existing de-duplication, go through `filterVenueFlies(recs.map(r => ({...r, n: r.fly_name})), rankRows, catalogue, bans, 12)`. This drops a venue-ranking fly the catalogue does not grade for the month, a banned fly, and a second spelling of the same fly.
4. **`venue_flies`:** `filterFliesForMonth(filterVenueFlies(advice.f, rankRows, catalogue, bans, 999), month, 12)`. `filterFliesForMonth` then orders what is left, as it does today.
5. **No rank rows for the cell** (table empty, or a water type 8–10): skip the filters and keep today's lists. Never return an empty list just because the table is missing.

## Task 3 — Tests (Deno)

- `_shared/fly_lists.test.ts`:
  - `rankedCatalogueFlies` with `["buoyant_lure"]` drops a row whose `ban_classes` is `'["buoyant_lure","nymph"]'`.
  - `filterVenueFlies` gives exactly `['alex', 'Damsel Nymphs', 'Local Special']` for:
    - flies `Mayfly, Booby, alex, Damsel Nymphs, Damsel Nymph, Mini Snake, Local Special`;
    - rank rows `Diawl Bach, Booby, Snake, Alexandra, Damsel Nymph`;
    - catalogue names `Diawl Bach, Booby, Snake, Alexandra (alias "alex"), Damsel Nymph, Mayfly`;
    - bans `["buoyant_lure","tandem_lure"]`.
  - (Same case as `FishingDiary/__tests__/flyLists.test.ts` on master.)
- `plan_engine.test.ts`: still 81/81 on the updated cases.

## Questions (answer in the response)

1. Does any other function or PWA screen read `fly_water_type_monthly` to show a top-flies list? Name it, so the next prompt can move it onto `fly_month_rank` too.

## Response

Write `lovable instructions/responses/311_response.md`, kept short:
- files changed and the migration SQL;
- the answer to the question above;
- the test results;
- anything done differently from this prompt.

**Credits:** end the response with two lines: the credits this prompt used, and the credits remaining on the account ("not visible" if you cannot see them).
