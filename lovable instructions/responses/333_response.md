# 333 response

Applied safety-first advice using master’s `day_state.ts`, `advice_bands.ts`, `card_lines.ts` and `day_state_cases.json` unchanged. One day state uses nullable weather inputs, the existing capped water-temperature estimate, and gauge/test river state; rain-only readings become null so the classifier owns any rain proxy. Missing forecasts still classify.

All ordered safety lines are returned separately and displayed before the date, with bold titles and stop/warning/plain styles; never sliced or collapsed. Flood/hot-river stops suppress plans/read text and paid prose/quota; boats-off passes boats=0 to the engine; rising-river and strong-wind warnings keep plan rows. Closed season/day/closure answers carry no safety lines. Migratory-only days give the specified salmon/sea-trout message and status instead of plain Closed; trout-open days name known migratory species. Card and rule heavy rain both begin at 15 mm.

## Files changed
- `supabase/functions/get-venue-advice/index.ts` and new `day.ts`, `day.test.ts`, `safety_handler.test.ts`.
- `supabase/functions/_shared/day_state.test.ts`, `plan_venue.ts`, `test_inputs_wiring.test.ts`.
- `src/components/advice/AdviceCard.tsx`, `AdviceCard.test.tsx`, `src/services/adviceService.ts`, `src/lib/prompt309.test.ts`.
- `supabase/functions/ask-ghillie/logic.ts`, `logic.test.ts`: accept added closure/migratory status values; retain the migratory message without saying all fishing is closed, and forward every safety line/species note into grounding.
- `docs/ADVICE_SCREEN_SPEC.md`, roadmap, generated database types/history.

Migration: `drizzle/migrations/0070_333_venue_closure.sql`. Verified nullable text column exists.
```sql
ALTER TABLE public.venue_plan_facts ADD COLUMN closure text;
```

Services deployed: `get-venue-advice` and `ask-ghillie`; `get-venue-advice` redeployed after the review fix.

## Verification
- 153/153 master day-state cases (each a separate Deno test).
- Exact Tyne season results and 10 February 2027 wording; November plain closure, known migratory note, and explicit closure priority.
- River adapter: today/past gauge, future projection, spate-risk promotion, test input, reading timestamps and rain exclusion.
- Exact strong-wind type-7 safety wording; no forecast/unknown wind, chalk-stream rain exclusion, 15 mm heavy boundary and conditional 20 C substitution.
- Whole deployed advice handler with stubbed external services: gale removes boat rows, strong wind retains them; gauge flood and model-hot river stop all plans/read text; rising river retains plans; season/day/closure suppress safety; migratory-only message; missing forecast; rule/card rain agreement.
- 292/292 shared/advice server tests, 426/426 app unit tests. Typecheck clean. No browser checks, live/test-login calls or paid AI calls. Independent review found one high safety issue in 333: flood/hot-river stops could still produce contradictory paid prose. Fixed by skipping prose and quota for those stops; a new deployed-branch regression verifies it and normal warning-day prose. No remaining reported findings.

## Prompt answers / differences
(a) Both `/results` (`src/pages/Results.tsx`) and Advice `/queries` (`src/pages/Queries.tsx`) render `src/components/advice/AdviceCard.tsx`. Results retains a separate legacy card for pre-V5/Home answers; it does not render get-venue-advice safety fields. Fresh and saved structured venue cards use the shared card.

(b) No other deployed function calls `ruleTemp`, `ruleRain`, `ruleWaterTemp`, `ruleLight` or `riverState`; their callers are in get-venue-advice, with `src/lib/venueAdviceRuleBands.test.ts` exercising their legacy definitions. They remain only for the project's mandatory documented rollback paths, rather than being deleted. Normal safety-first rules use `day_state.rule_bands`; `SAFETY_FIRST_V9` follows existing PLAN_ENGINE_V6 / ADVICE_V3 / MATCH_V2 switches. Legacy rain wording also remains selectable when safety integration is off.

The existing season-status object remains for ordinary seasons; new closed/migratory-only values are added. Both web and Ghillie readers handle them. Phone rendering remains Claude’s follow-up, as requested. Master must publish closure JSON text for its five named waters; no closure values were invented or written here. Claude probes the live services after deployment; web display changes still need publishing.

Credits this prompt used: not separately visible; 332 and 333 share one chat request (7.60 credits recorded so far at 19:20 UTC, not final).
Credits remaining on the account: 60.68 at the same check (may change before completion).
