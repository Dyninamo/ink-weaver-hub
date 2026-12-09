# 294 — session weather: the venue by id, and for Home the angler's own position

**Date:** 2026-12-09
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it, it is
**published (Update)**, and the checks under "Verify" pass.
**Origin:** owner, 2026-12-09. Sindri (test login, 291) will test the diary in Iceland in winter by
starting **Home (practice / no real venue)** sessions wherever he is. Found while checking that:
`poll-session-weather` finds the weather position by **venue name**, first exactly, then with
`ilike('%' || venue_name || '%')` on `venues_new` and then on `venue_metadata`. A Home session's
`venue_name` is "Home", which matches **"Home Fishery"** (51.85, -2.58, Gloucestershire): every Home
session anywhere has been logging that fishery's weather. Any other session whose name is a part of a
real venue's name has the same fault. CLAUDE.md: identity is resolved once, at write time; sessions
carry `venue_id`, so the name must not be matched again here.

## Task 1 — where the weather is for

In `supabase/functions/poll-session-weather/index.ts`, replace the three name lookups with, in order:

1. **The session has a `venue_id`** → that row of `venues_new` (by id, with the service role, so a
   test venue is found for its own test login). Use its latitude/longitude.
2. **No `venue_id`** (Home, or a name that matched no venue) → **the angler's own latest position for
   this session**: the newest point in `session_trails` for the session, else the newest
   `session_events` row with a latitude/longitude, else the session's own latitude/longitude.
3. **Nothing found** → do not fetch; return 200 `{ "skipped": "no position" }` and write nothing to
   `weather_log`. Never fall back to a name match.

Add `venue_id` (and the session's own position columns) to the session `select`. Record in each
`weather_log` entry which rule gave the position: `"position_source": "venue" | "angler"`.

The angler's position goes only to OpenWeather (as the venue's does today) and into the angler's own
`weather_log`; nothing else.

## Task 2 — the same fault elsewhere

Search `supabase/functions/` and `src/` for any other place that finds a venue for a **session** by
`ilike` on a name with `%…%` and report it. (`get-ai-advice-v2` line ~614 searches venues for a
typed advice term; that is a search box, not a session, and stays.)

## Verify

1. As the Lovable test login: start a Home session (water type stillwater) with the browser's
   position set to Reykjavík (64.1466, -21.9426); log a catch; wait for one weather poll. The
   `weather_log` entry has `position_source: "angler"` and a temperature for Reykjavík, not
   Gloucestershire (compare with OpenWeather for both points). End it.
2. As the Lovable test login: a session at Lovable Test Stillwater → `position_source: "venue"` with
   that venue's coordinates.
3. A session with no `venue_id` and no position at all → 200 `skipped`, `weather_log` unchanged.
4. Not signed in → 401; another user's session → 403 (unchanged).
5. Purge `lovable` afterwards (`admin-purge-test-data`, `dry_run: false`).

## Rollback

Restore the previous `poll-session-weather` (name lookups). No data change to undo; `weather_log`
entries written meanwhile keep their `position_source`.

## Master side (not for Lovable)

Diary weather already on master from past Home sessions is Home Fishery's; master has no real-user
Home sessions today (checked 2026-12-09: no session without a `venue_id`), so nothing to repair.
