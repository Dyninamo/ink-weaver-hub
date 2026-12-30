# 336 — The plan changes with the day

Applied; `get-venue-advice` deployed. Web display awaits publishing.

## Files changed
- `_shared/plan_engine.ts`, `plan_engine_cases.json`, `plan_engine_day_cases.json`, `plan_engine_plans.json`: copied from `lovable instructions/336_files/` byte for byte (the 81-case file already matched, so has no diff).
- `supabase/functions/get-venue-advice/index.ts`: `PLAN_BY_DAY_V10 = true` passes the existing classified day to the engine, including unknown-weather days; exposes each row’s `variant` / `expect` and `plan_dropped`. Off calls with null (equivalent to the default no-day argument) and omits all new fields. Existing safety, boat and closure gates remain.
- `src/services/adviceService.ts`: additive response fields.
- `src/components/advice/AdviceCard.tsx`: exact hard/good notes and every unchanged “Not today: {reason}” line. Fair/null/absent expectations add nothing. Drops display even if no rows remain; closed cards hide them.
- `_shared/plan_engine.test.ts`, `get-venue-advice/safety_handler.test.ts`, `AdviceCard.test.tsx`: parity, day cases, whole-handler scenarios and card checks.
- `docs/ADVICE_SCREEN_SPEC.md` updated first; `roadmap.md` updated.

## Verification
462/462 app unit tests; 296/296 server tests across `_shared`, `get-venue-advice`, `ask-ghillie`, `admin-upsert`. Includes all 81 unchanged seasonal cases and all 162 day cases. Handler checks cover strong wind on a large stillwater in May, calm wild-loch dapping removal in July, rollback seasonal output, and unknown-weather content parity. Latest platform typecheck: build OK. Independent review: 0 critical / 0 high. All four supplied files verified with byte comparisons.

No live calls, browser checks or test-login sessions, as requested. Claude’s live probes and phone rendering remain. Master must publish the variant-bearing `advice_tactical_plans.meta` rows for those changes to affect live advice; this prompt changes no tables or live plan data.

## Differences
No scope changes. The master’s strong-wind reservoir variants have null expectations; tests assert their exact ids and rigs rather than invent a rating. The calm-loch dropped row’s label is “Day, from a boat in a big wave”; its unchanged reason identifies dapping. The card also handles a drop-only plan with no message. Rules effects, separate fly ranking and new layout are untouched.

Credits this prompt used: not visible.
Credits remaining on the account: not visible.
