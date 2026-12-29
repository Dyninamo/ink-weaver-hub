# 324 — Ghillie boat or bank

Applied; `get-venue-advice` and `ask-ghillie` deployed. No migration or new service; auth unchanged. Web changes are not published.

## Files changed
- `supabase/functions/get-venue-advice/index.ts`: nullable `boats` in the existing plan-engine response.
- `supabase/functions/ask-ghillie/{index,logic}.ts`: access grounding, guarded `needs_access` in both successful response paths, no clarification chips, and plan-window fishing hours.
- `src/lib/ghillieAccess.ts`, `src/pages/Queries.tsx`, `src/components/{advice/AdviceCard,diary/AskGhillieOverlay}.tsx`: both choice buttons, same-question retries and last 30 water/day preferences.
- `src/contexts/AuthContext.tsx`: clear preferences on successful sign-out. Existing account-deletion `clearDevice()` clears all local storage, including this key; no deletion changes needed.
- Advice spec, roadmap and associated app/server tests updated.

## Checks
- Vitest: **423 passed**, including both screens, both overlay choices, cleared-draft replay, saved preferences, storage-denied replay and the deployed clarification guard.
- `deno test --allow-read supabase/functions/`: **70 passed**, including all existing tests and six new Ghillie cases.
- Typecheck: **build OK**; `git diff --check` clean. Review: **0 critical / 0 high**.
- No browser, test-login, paid-answer or other live calls; Claude's live probes remain outstanding.

## Differences
The shared advice renderer owns its buttons so the card and standalone answer cannot differ. The advice-screen retry changes its access query key without rebuilding the card or re-parsing the day; an in-memory choice also lets the immediate retry succeed when local storage is blocked. Mid-session retry preserves the original enriched question and London date even if the draft was cleared. Device persistence is unavailable when storage is blocked.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
