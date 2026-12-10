# 307 — Shared advice map: no script from a sharer; query_cache server-only; two tables back on the publish list

**Date:** 2026-12-10
**Status:** drafted, **not sent**.
**Origin:** Claude's security review of the hub at `39ddb17`, 2026-12-10. Both findings were upheld by an
independent second opinion. Split out of 306 to go now, because ordinary users can reach both today. The rest of 306
waits for the January credit refill.
**Not in this prompt:** everything else in 306.

**Credits are short: one pass.** Do not test on the live site with a test login and do not run clean-ups:
Claude checks the live site afterwards. Unit tests only.

## Task 1 — Stored XSS in the shared advice map

`src/components/FishingMap.tsx` builds Leaflet popup HTML from `recommended_locations[].name` and
`.description` by string interpolation. Those values come from the sharer's own `queries` row, which its owner
can update, so a shared report can run the sharer's script in the viewer's browser, where the Supabase
session is stored.

- Build each popup from DOM nodes: `document.createElement`, set `textContent` (never `innerHTML`) for the
  name and description, and pass the element to `marker.bindPopup(element)`. Take the type label and colour
  only from the fixed three types (`hotSpot`, `goodArea`, `entryPoint`), never from `loc.type` itself.
- Check the same file and `src/components/map/` for any other `bindPopup`, `setContent`, `setHTML` or
  `innerHTML` that takes data values, and give each the same treatment. List them in the response.
- `supabase/functions/get-shared-report/index.ts`, as a second layer for old cached bundles: before returning
  the report, rebuild `recommended_locations`. Keep at most 20 items, each
  `{ name: ≤ 100 characters, description: ≤ 500 characters, type: one of the three (default hotSpot),
  coordinates: [lat, lng] }`, with `<` and `>` removed from name and description. Drop items without two
  finite in-range coordinates, drop every other key, and return `[]` if the stored value is not an array.

## Task 2 — `query_cache` server-only

`query_cache` is readable without signing in, and it holds diary catch positions and Claude prose.
`get-venue-advice` reads and writes it with the service role, so no client needs it. Migration:

```sql
DROP POLICY IF EXISTS "Allow public read of cached advice" ON public.query_cache;
REVOKE ALL ON public.query_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.query_cache TO service_role;
```

RLS stays enabled with no policies, like `openweather_cache` in 0047. List `pg_policies` for the table in
the response, and drop any other policy still on it. Check `src/` has no direct read of `query_cache`.

## Task 3 — Two tables missing from `sync_allowed_tables` (306 follow-up)

306's list left out two tables master publishes. That was Claude's error: a master table with no `publish`
key in the manifest is published by default. As things stand, the weekly publish on Sunday fails on
`venue_aliases`. Migration:

```sql
INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_aliases'), ('venue_station_map')
ON CONFLICT DO NOTHING;
```

`fishing_sessions` and `session_events` stay off the list.

## Verification (unit tests only; Claude probes live)

1. A `FishingMap` test: a location named `<img src=x onerror=alert(1)>` renders as that text, and no `img`
   element is created.
2. A `get-shared-report` test: a script string, an 'onerror' attribute, extra keys and 30 items come back
   escaped, stripped and cut to 20.
3. The migration asserts that both names are in `sync_allowed_tables`.
4. Whole suite and build pass.

## Response

Write `lovable instructions/responses/307_response.md`, kept short: the files changed, the migration SQL, the
`query_cache` policies found, any other popup or HTML sinks fixed, test results, and anything done
differently from this prompt.

**Credits:** end the response with two lines: the credits this prompt used, and the credits remaining
on the account. If you cannot see them, write "not visible" for each.
