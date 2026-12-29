# 327 response

- Changed `supabase/functions/ask-ghillie/logic.ts`: added the supplied `fishingHoursLine`, included its computed start/end and sunset comparison before the tactical plan, and replaced the prompt rule with the exact requested wording.
- Changed `supabase/functions/ask-ghillie/logic.test.ts`: kept existing tests, updated the old rule assertion, and added after/before/equal sunset, over-an-hour, missing sunset, empty/unreadable plan, Grafham fixture and closed-water cases. Updated `roadmap.md`.
- Verification: `deno test --allow-read supabase/functions/` — 86 passed; `bun run test --maxWorkers=2` — 423 passed. Platform typecheck clean; review: 0 critical / 0 high. Deployed `ask-ghillie`.
- Done differently: explicitly suppress the hours line for closed waters even if a leftover plan is present; added that regression and an unreadable-plan check. No migration, screen or auth changes. No live calls or test-login checks; Claude's live probes remain outstanding.

Credits used by this prompt: not visible
Credits remaining on the account: not visible