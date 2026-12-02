# 247 — AI quotas, weather gates, share-link lookup RPC

## Checklist
- [x] T1 migration: `ai_usage_daily` + `consume_ai_quota()` (security definer, revoked from public/anon/authenticated, execute granted to service_role); `_shared/ai_quota.ts`.
- [x] T1 quota consumed just before the paid call in `get-ai-advice-v2` (once per request; not when `skip_ai` on the main path), `get-fishing-advice` (20) and `ask-ghillie` (30); 429 `Daily limit reached - try again tomorrow`.
- [x] T1 `ask-ghillie` reads its own `cached_until` cache before quota and before Anthropic, returns `cached: true`, inserts nothing; catch block returns `Internal error`.
- [x] T2 `get-weather-forecast`: `requireUser` first after OPTIONS; no `details` in errors; `verify_jwt = false` left.
- [x] T3 `poll-session-weather`: strict `user_id !== user.id`; `owm.message` / `updateErr.message` no longer returned, logged instead.
- [x] T4 `get_share_link()` RPC; `SessionShareView.tsx` uses it (first row; no row = not found); `share_links_public_read` **unchanged** (confirmed still present).

## Files changed
- `supabase/functions/_shared/ai_quota.ts` (new)
- `supabase/functions/ask-ghillie/index.ts`
- `supabase/functions/get-fishing-advice/index.ts`
- `supabase/functions/get-ai-advice-v2/index.ts`
- `supabase/functions/get-weather-forecast/index.ts`
- `supabase/functions/poll-session-weather/index.ts`
- `src/pages/SessionShareView.tsx`
- `src/integrations/supabase/types.ts` (regenerated)
- Migration: `drizzle/migrations/0001_ai_quota_and_share_link_lookup.sql`

## Deviations / notes
- `get-ai-advice-v2` archetype (Home) path ignores `skip_ai` and always calls Anthropic, so it always consumes one unit. Only the main path honours `skip_ai`.
- `ask-ghillie` cache: rows are matched in TypeScript on `trim().toLowerCase()` of the question (PostgREST `ilike` treats `*`, `%`, `_` as wildcards). Rows with `model = 'fallback'` (Anthropic unreachable) are never served from cache, so an outage is not cached for 6 h. A "hiccup parsing" answer still is.
- `poll-session-weather`'s outer catch still returns `err.message`; it was not named in the prompt and was left alone.
- `ai_usage_daily` has `GRANT ALL ... TO service_role`. No policies.

## Probes run
- `get-weather-forecast`, `poll-session-weather`, `ask-ghillie`, `get-ai-advice-v2`, `get-fishing-advice`: no creds → 401; anon key → 401.
- `rpc/get_share_link` with an unknown token (anon) → `[]`.
- `rpc/consume_ai_quota` as anon → 42501 permission denied. `ai_usage_daily` as anon → `[]`.
- **Not run:** same question twice → `cached: true`; 31st call → 429; NULL-owner session → 403; valid/expired share token (the table holds no live or expired link to test with).
