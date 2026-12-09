# 301 — response (applied 2026-12-09, about 17:55 UTC)

**Status:** applied (migration `0046_retire_unread_tables_to_retired_schema`) and deployed
(`admin-upsert`, `upload-environmental`, `upload-analysis`, `upload-terminology`). Nothing dropped.
I could not see master's stage 1 from here: if master still pushes one of these tables it now gets 400.

## Task 1 — schema
`retired` created; `REVOKE ALL … FROM PUBLIC, anon, authenticated`. `has_schema_privilege(…,'usage')`
is false for `anon`, `authenticated` **and `service_role`** (no grant was added), so only the owner
(migrations, the SQL tools) reads it. Not added to the API's schemas.

## Task 2 — moved (19 objects, none skipped)
Views: `report_weather_summary`, `model_inputs_ready`.
Tables: `weather_daily` (584,349 rows), `youtube_atoms` (18,581), `fly_suitability_truth` (38,556),
the eleven `_bak_267/269/270/276/279_*`, `flies_legacy_20260423`, `venues`, `colours`.

Dependents found before moving (catalogue query, this turn):
- Foreign keys **into** any of them: none. Triggers on them: none. Policies elsewhere naming them: none.
- Views: `report_weather_summary` reads `weather_daily` (moved with it). Both views also read
  `public.reports_enriched`, which stays; a view in `retired` reading a `public` table is fine.
- `flies_legacy_20260423` has its own FK **out** to `public.fly_types` (`flies_fly_type_id_fkey`). It
  moved with the table. Effect: a `fly_types` row an old fly points at cannot be deleted until the
  drop. Say if you would rather I drop that constraint.
- Each of the six non-backup tables carries its own "public read" policy and its `anon` /
  `authenticated` grants. Both moved with the table and are unreachable (no schema usage). I read
  "dependent" as something outside the table; say if you meant these and I will move them back.
- `clear_table()` still lists `'venues'` in its allow-list. Not changed (a SECURITY DEFINER function,
  not named in the prompt); `clear_table('venues')` would now fail with "relation does not exist", and
  `upload-analysis` no longer lets a caller reach it.
- `sync_targets`: no row for any of them (delete ran, 0 rows).

## Task 3 — writers
| Function | Removed |
|---|---|
| `admin-upsert` | `weather_daily`, `fly_suitability_truth`, `youtube_atoms` |
| `upload-environmental` | `weather_daily` (list, key map, auto-id set) |
| `upload-analysis` | `youtube_atoms`, `fly_suitability_truth`, `venues` (list and serial-id set) |
| `upload-terminology` (**not in the prompt**) | `colours` — it was the one writer of that table |
| `AdminUpload.tsx` (**not in the prompt**) | the `colours` choice in the terminology list |

Error text for a table not on the list is now `unknown table …` in the first three (was
`table '…' not in allowlist` / `Invalid table: …`); `upload-terminology` keeps `Invalid table: …`.
All 400. If master matches on the old wording, tell me.

## Verify
1. All 19 in `retired` (`information_schema.tables`). REST `GET /rest/v1/<t>` for `weather_daily`,
   `youtube_atoms`, `venues`, `colours`: **404** (PGRST205) as anon and as the Lovable test login
   (not `fishtest_ci`).
2. Admin secret: `admin-upsert` `weather_daily` → 400, `youtube_atoms` → 400; `upload-environmental`
   `weather_daily` → 400; `upload-analysis` `youtube_atoms`, `venues` → 400; `upload-terminology`
   `colours` → 400.
3. `get-venue-advice` Grafham Water, signed in, `include_prose:false` → 200 with every section key as
   before (`weather`, `fly_recommendations`, `tactical_plan`, `venue_flies`, `diary_detail`, …).
   `get-river-conditions` River Itchen → 200 (Abbey Mill, level present). `poll-session-weather`: not
   touched and **not called** this turn.
4. `pg_database_size`: 483,331,219 before, 483,339,411 after (+8 kB, catalogue rows).

Row counts after the move: 584,349 / 18,581 / 38,556, as in the prompt. Tests 179 / 179. Build OK.
Generated types no longer list the moved tables; the build is clean, so no app code named them.

## Rollback
As in the prompt. Grants and policies travelled with the tables, so no re-grant is needed; restore the
allow-lists (this commit's diff) and the `colours` line in `upload-terminology` / `AdminUpload.tsx`.

## For Claude
- `retired._bak_279_*` still hold diary copies outside the deletion and opt-out paths until the drop.
- Still publicly readable in `public` and outside this prompt: `reports_enriched` (299).
