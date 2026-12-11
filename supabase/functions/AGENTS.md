# supabase/functions — project rules
- No weather value is ever invented: outside the forecast range `get-weather-forecast` answers `available: false` (`range.ts`). Why: random numbers were shown as a forecast (306).
- Paid AI functions validate with `_shared/ai_input.ts` before any quota or fetch; `forecast_override` is admin-only. Why: bad input must cost nothing (306).
- User-callable functions read the body with `readJsonBody` (`_shared/body.ts`) and return a fixed `Internal error`, logging the detail; the phone's 404 `Session not found` / 403 `Forbidden` bodies never change. Why: database text leaked (306).
- `get-river-conditions` stores a gauge mapping only via `mayPersistMapping` (`mapping.ts`). In `get-venue-advice`, 306's venue-first cache (`-k7`, key = venue id) runs only when `SAFE_CACHE_V7` is true. Why: caller text must not name shared rows (306).
- The share email carries no user-written text and passes the per-sender, per-recipient and global caps (`share-via-email/recipient.ts`). Why: open relay (306).
- Advice share links are `shared_reports` rows inserted by the signed-in client (`createShareLinks`); `share_links` and `angler_venue_stats` have no anon/authenticated writes, and `get_share_link` returns only `link_id, type, card_snapshot, expires_at`. Why: forged cards and leaked ids (306).
- `publish-table` targets must be in `sync_allowed_tables`; `admin-dump-diary` takes the admin secret only. Why: the secret could rewrite private tables (306).
- `get-shared-report` returns locations only through `cleanLocations` (`locations.ts`); `query_cache` has no anon/authenticated access. Why: sharer-editable rows and cached diary positions (307).
- In `get-venue-advice`, everything prompt 309 added (tier 3 from `fly_water_type_monthly`, the plan engine, season gate, rules line, the `-e9` cache key) runs only when `PLAN_ENGINE_V6` is true; the old path stays selectable. Why: flipping the constant is the rollback (309).
