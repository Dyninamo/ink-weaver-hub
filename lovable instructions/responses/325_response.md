# 325 — Firmer Ghillie boat-or-bank rules

Applied; `ask-ghillie` deployed.

- Changed `supabase/functions/ask-ghillie/logic.ts`: the three access rules now use the exact requested wording. Known boat waters with no access choice ask before answering when/opening-hours, where or how questions; fly, knot, rules, season and weather questions answer normally. Boat answers turn plan bank places into drifts and never invent boat times.
- Updated `supabase/functions/ask-ghillie/logic.test.ts`: question-kind clarification, boat tactics/times, bank-only answers and false/missing boat availability assertions.
- `deno test --allow-read supabase/functions/`: **70 passed, 0 failed**, including all 15 Ghillie tests. Typecheck: **build OK**. Review: **0 critical / 0 high**.
- App regression suite (`bun run test -- --maxWorkers=2`): **423 passed, 0 failed**.
- No migration, screen, auth, server-guard or other prompt changes. Roadmap and saved requirement updated. No browser, test-login or live AI calls; Claude's live probes remain outstanding.

Differences: none in the requested implementation.

Credits used by this prompt: not visible
Credits remaining on the account: not visible