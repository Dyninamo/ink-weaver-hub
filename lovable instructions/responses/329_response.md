# 329 response

- Changed `supabase/functions/ask-ghillie/logic.ts`: `fishingHoursLine` accepts `boats = false` and appends the exact fishery-set boat-times caveat before the full stop. `adviceBlock` passes `a.boats === true && access !== "bank"`. Added the exact no-invented-boat-details rule immediately after the no-contradiction rule in every advice prompt.
- Added three regression tests in `supabase/functions/ask-ghillie/logic.test.ts`: exact hours strings for true/false/omitted, block handling for no access/boat/bank and false/null/unknown boats, and the exact rule in every advice prompt including closed waters. Kept every existing test.
- Verification: `deno test --allow-read supabase/functions/` — 89 passed; `bun run test -- --maxWorkers=2` — 423 passed. Platform typecheck clean; review: 0 findings. Deployed `ask-ghillie`.
- Nothing done differently in the service. Updated project memory and `roadmap.md` for tracking. No migration, screen or auth changes; no live calls or test-login checks. Claude's live probes remain outstanding.

Credits used by this prompt: not visible
Credits remaining on the account: not visible