# 307 — response

Applied 2026-12-10 in one pass. Unit tests only; nothing was tried on the live site and no clean-up was run.

## Files changed

| File | Change |
|---|---|
| `src/components/map/popupContent.ts` (new) | `buildLocationPopup`, `buildEventPopup`, `LOCATION_TYPES`, `locationTypeKey`: popups built with `createElement` + `textContent` |
| `src/components/FishingMap.tsx` | `marker.bindPopup(buildLocationPopup(loc))`; the HTML string is gone. Label and colour come from `LOCATION_TYPES` (unknown type → `hotSpot`) |
| `src/components/map/LiveSessionLayer.tsx` | `Popup.setHTML(...)` → `setDOMContent(buildEventPopup(...))` |
| `supabase/functions/get-shared-report/locations.ts` (new) | `cleanLocations` |
| `supabase/functions/get-shared-report/index.ts` | returns `cleanLocations(...)`; the preview count is the cleaned length. Deployed |
| `drizzle/migrations/0052_307_query_cache_server_only_and_publish_list.sql` | Tasks 2 and 3 |
| `src/lib/prompt307.test.ts` (new) | 7 tests |
| `package.json` | dev dependency `jsdom` (+ `@types/jsdom`), used by that one test file via `// @vitest-environment jsdom` |
| `src/components/AGENTS.md` (new), `supabase/functions/AGENTS.md` | one rule each |

## Popup and HTML sinks

| Place | Takes data? | Result |
|---|---|---|
| `FishingMap.tsx` `bindPopup` — `loc.name`, `loc.description`, `loc.type` | yes | **fixed** |
| `map/LiveSessionLayer.tsx` `Popup.setHTML` — `g.summary` (built from the angler's own diary event) and the event time | yes | **fixed** (not in the prompt's list by name, same treatment) |
| `map/VenuePinMarker.tsx` `el.innerHTML = '<div class="vp-dot"></div>'` | no, fixed string | left |
| `FishingMap.tsx` `L.divIcon` html | no, three fixed colours | left |
| `diary/SessionTrailMap.tsx` `L.divIcon` html | size, border and a colour passed by the component, no row text | left, not traced further |
| `ui/chart.tsx` `dangerouslySetInnerHTML` | chart config colours from code | left |

No other `bindPopup`, `bindTooltip`, `setContent`, `setHTML` or `innerHTML` in `src/`.

## `cleanLocations`

Not an array → `[]`. Otherwise the first 20 items that are objects with `coordinates` of exactly two finite
numbers, latitude −90…90 and longitude −180…180. Each becomes
`{ name, description, type, coordinates }` only: `<` and `>` removed, then name cut to 100 and description
to 500 characters; a non-string name or description becomes `""`; `type` outside the three becomes `hotSpot`.

## Migration SQL (0052)

```sql
DROP POLICY IF EXISTS "Allow public read of cached advice" ON public.query_cache;
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='query_cache' LOOP
    EXECUTE format('DROP POLICY %I ON public.query_cache', p.policyname);
  END LOOP;
END $$;
ALTER TABLE public.query_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.query_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.query_cache TO service_role;

INSERT INTO public.sync_allowed_tables (table_name) VALUES ('venue_aliases'), ('venue_station_map')
ON CONFLICT DO NOTHING;
```

followed by a `DO` block that fails the migration unless: both names are in `sync_allowed_tables`;
`fishing_sessions` and `session_events` are not; `query_cache` has no policy; anon and authenticated have no
SELECT; service_role has all four rights.

## `query_cache` policies

Before: one — `Allow public read of cached advice`, SELECT, roles `{anon,authenticated}`,
`USING (expires_at > now())`. RLS was already on.
After (queried): 0 policies, anon SELECT false, authenticated SELECT false. `sync_allowed_tables` has 67 rows.

`src/` has no read of `query_cache` (only the generated types file names it).

## Tests

`bunx vitest run`: 30 files, **229/229 pass**. Build OK.

1. Location named `<img src=x onerror=alert(1)>` → `h3.textContent` is that text, 0 `img`, 0 `script`. ✔
2. 30 items with script names, an `onerror` description and extra keys → 20 items, four keys each, no `<`/`>`. ✔
3. Migration assertion on both names. ✔ (applied)
4. Suite and build. ✔

## Done differently

- "Escaped" in verification 2: the prompt's task text says remove `<` and `>`, so they are removed, not
  turned into entities. `onerror=alert(1)` stays as plain text.
- The popup builders live in `src/components/map/popupContent.ts`, not inside `FishingMap.tsx`, so the test
  can import them without loading Leaflet.
- `jsdom` added as a dev dependency for test 1 (the suite's default environment is `node`).
- The migration also drops any policy left on `query_cache` by loop and re-states RLS on.

## Not checked

- Nothing on the live site: the shared report page, the live session map popup, an anonymous read of
  `query_cache`, a publish of `venue_aliases`.
- The web changes (both popups) are in the preview only until the app is published. The service change and
  the migration are live.

Credits used by this prompt: about 2.7 when this was written (not final)
Credits remaining on the account: 73.51
