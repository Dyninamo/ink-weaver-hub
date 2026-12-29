# 323 — Ghillie dates and sender default

Applied; `ask-ghillie` deployed. No migration, new service, screen change or live/test-login call.

Files changed:
- `supabase/functions/ask-ghillie/logic.ts`: optional today in date lines and advice grounding; the exact requested relative-date rule.
- `supabase/functions/ask-ghillie/index.ts`: London today passed to both date lines and grounding. Auth, date checks, window, quota and answer handling unchanged.
- `supabase/functions/_shared/site.ts`: only `.uk` → `.fish` in the default sender; display name and `MAIL_FROM` override unchanged. Mail services were not redeployed or called.
- `supabase/functions/ask-ghillie/logic.test.ts`: five new regressions; all four existing tests retained.
- `src/lib/senderDefault.test.ts`: default domain and override regression.
- `src/lib/prompt314.test.ts`: previous wiring assertion updated to require the new today argument.
- `roadmap.md`: completion recorded.

Checks: 403/403 Vitest tests; `deno test --allow-read supabase/functions/` 64/64 (including 9 Ghillie tests); latest platform typecheck build OK; diff whitespace check clean; review 0 critical / 0 high. Claude’s live probe remains outstanding.

Done differently: only the existing prompt-314 wiring test needed updating to match the requested dateLine signature. No other behaviour changes.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
