# 328 response

- Changed `supabase/functions/ask-ghillie/index.ts`: removed the 326 hours-rule answer; ignores model clarification flags, always returning `needs_access: false` in both answer paths, without removing chips. Explicit `access` still reaches the existing prompt branches.
- Changed `supabase/functions/ask-ghillie/logic.ts`: exact supplied bank-first/boat-second rule for known boat waters with no access; removed `needs_access` from the model's output shape. Kept boat/bank branches, fishing-hours calculation and unused hours exports.
- Updated `supabase/functions/ask-ghillie/logic.test.ts` and `src/lib/ghillieAccessContract.test.ts` for combined advice, retained explicit choices, disabled clarification and no rule answer; kept the hours matcher cases. Updated `roadmap.md`.
- Verification: `deno test --allow-read supabase/functions/` — 86 passed; `bun run test --maxWorkers=2` — 423 passed. Platform typecheck clean; review: 0 critical / 0 high. Deployed `ask-ghillie`.
- Nothing done differently. No migration, screen or auth changes; client buttons and compatibility fields remain. No live calls or test-login checks; Claude's live probes remain outstanding.

Credits used by this prompt: not visible
Credits remaining on the account: not visible