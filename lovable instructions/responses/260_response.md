# 260 — response

**Prompt:** `260_2026-12-07_VENUE_ADVICE_CACHE_KEY_PROSE.md`
**Status:** applied and deployed 2026-12-07. Runtime check run signed in by Lovable (owner's session) and passed. Task 2's failure path not exercised live.

## Changes (one file, `supabase/functions/get-venue-advice/index.ts`)

- **Task 1:** line 104, cache key is now
  `venue-advice-${venueId || venueName}-${date}-${premium}-${includeProse ? 'prose' : 'data'}`.
- **Task 2:** line 323, the `query_cache` upsert is wrapped in `if (!includeProse || structured.prose) { ... }` with the prompt's comment, verbatim. The response is returned as before.
- Nothing else changed: expiry (6 h), prose model and prompt, 259 wind code, other functions, tables, migrations and pages untouched. No old cache rows deleted.

Deployed source SHA-256: `8d8df1060f880e08fa64ee21bc56992459bc5ac8b258abbda9d9008ee5057ac4`.

## Verify

- `grep -n "'prose' : 'data'"` → line 104. `grep -n "!includeProse || structured.prose"` → line 323.
- Runtime, Grafham Water, date 2026-12-10 (no cache row existed for it), signed in:
  1. `include_prose: false` → 200, `prose` empty. Weather: mean 5.3 m/s, max 6.5, band `moderate`.
  2. `include_prose: true` → 200, `prose` non-empty (814 characters, begins "With the mild temperatures and moderate rainfall, the trout will be active...").
  3. `include_prose: true` again → 200, identical 814-character prose (served from cache).
- `query_cache` afterwards holds two separate rows: `...-2026-12-10-false-data` (no prose) and `...-2026-12-10-false-prose` (with prose).
- No credentials → 401 `Missing bearer token`.

## Not checked

- Task 2's failure path (AI call failing on a prose request, response returned but not cached) was not triggered live; it is covered only by reading the code.
- Two old-format rows remain (`Grafham Water-2026-12-08-false` without prose, `-2026-12-09-false` with prose). They no longer match any request and expire by 20:29 UTC today.
