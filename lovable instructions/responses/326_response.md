# 326 response

- Changed `supabase/functions/ask-ghillie/logic.ts`: exact supplied hours matcher and fixed clarification sentence.
- Changed `supabase/functions/ask-ghillie/index.ts`: returns `needs_access: true`, `chips: []`, `model: "rule"`, null query ID and the requested date before quota or the paid call. Closed waters bypass the rule; chosen access, bank-only/unknown waters and other questions keep their existing path.
- Changed `supabase/functions/ask-ghillie/logic.test.ts`: seven supplied question cases and an executed index-block regression covering the response, ordering and bypasses. Updated `roadmap.md`.
- Verification: `deno test --allow-read supabase/functions/` — 78 passed; `bun run test --maxWorkers=2` — 423 passed. Platform typecheck clean; review: 0 critical / 0 high. Deployed `ask-ghillie`.
- Nothing done differently beyond the permitted `!isClosed(advice)` guard and extra bypass regressions. No migration, screen or auth changes; no live calls or test-login checks. Claude's live probe remains outstanding.

Credits used by this prompt: not visible
Credits remaining on the account: not visible