# 337 — Plan engine gap fix

Applied; `get-venue-advice` redeployed with the corrected shared engine.

## Files changed
Copied unchanged from `lovable instructions/337_files/` to `supabase/functions/_shared/`:
- `plan_engine.ts`: the coverage check prevents extending an earlier row into time already covered by another retained row.
- `plan_engine_cases.json`: 1 of 81 seasonal cases regenerated (`spate_wales 2027-09-12`).
- `plan_engine_day_cases.json`: 11 of 162 day cases regenerated (six September spate-river and five July wild-loch cases).

All three copies match master byte for byte. No other application or test changes.

## Verification
261/261 server tests pass across `_shared` and `get-venue-advice`, including all 81 seasonal and 162 day-plan cases. Existing venue-advice handler tests pass unchanged; no pinned times needed updating. Latest platform typecheck: build OK. No live calls or browser checks; Claude probes live afterwards. Independent review: clean, 0 findings.

Credits this prompt used: 0.70 recorded so far at the check, not the final total.
Credits remaining on the account: 44.20 at the check.
