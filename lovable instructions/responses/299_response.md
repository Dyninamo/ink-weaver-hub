# 299 — response (read only, 2026-12-09)

**Status:** report only. No migration, no function change, no row changed for this prompt; the commit for
299 holds this file and the two under `299/`.

All figures read from the live database at about 17:40 UTC on 2026-12-09.

## 1. Sizes

- `pg_database_size(current_database())` = **483,323,027 bytes (461 MB)**. The platform's health reading
  at the same time: database 460.9 MB, **data disk 12 % used**, write-ahead log 304 MB, memory 57 %,
  13 of 90 connections.
- Plan and size limit: **not shown to me**. There is no dashboard for a Lovable Cloud database; the only
  figure available is "data disk 12 % used", which puts the data disk at roughly 4 GB if the 461 MB is
  most of what is on it (an inference, not a reading). I cannot confirm from here where the owner's
  Lovable screens show the plan or the disk size.
- 167 tables in `public`, **no materialised views**. Their sizes add up to 440 MB; the rest of
  the 461 MB is the other schemas and catalogues.
- The 47 tables named in step 2 add up to **287 MB**; `weather_daily` alone is
  183 MB (95.7 MB table + 87.3 MB indexes), the `_bak_*` tables 352 kB.

Largest 25 (every table, with bytes: [`299/sizes_all_tables.md`](299/sizes_all_tables.md)):

| # | table | rows | total | table | indexes |
|---|---|---:|---:|---:|---:|
| 1 | `weather_daily` | 584,349 | 183 MB | 95.7 MB | 87.3 MB |
| 2 | `venue_slices` | 897 | 75.4 MB | 1.7 MB | 128 kB |
| 3 | `catch_returns` | 43,905 | 43.0 MB | 35.8 MB | 6.7 MB |
| 4 | `fishing_sessions` | 39 | 29.9 MB | 18.7 MB | 11.2 MB |
| 5 | `catch_return_fish` | 164,913 | 25.8 MB | 12.7 MB | 13.0 MB |
| 6 | `fly_water_type_monthly` | 37,571 | 12.1 MB | 6.0 MB | 6.0 MB |
| 7 | `youtube_atoms` | 18,581 | 12.0 MB | 10.5 MB | 1.4 MB |
| 8 | `reports_enriched` | 7,361 | 9.2 MB | 6.8 MB | 2.3 MB |
| 9 | `sync_staging` | 0 | 6.5 MB | 0 B | 6.4 MB |
| 10 | `fly_suitability_truth` | 0 | 6.0 MB | 3.1 MB | 2.9 MB |
| 11 | `angler_type_weights` | 0 | 3.6 MB | 1.1 MB | 2.4 MB |
| 12 | `app_events` | 7,729 | 3.1 MB | 2.6 MB | 512 kB |
| 13 | `angler_profiles` | 0 | 2.7 MB | 1.5 MB | 1.2 MB |
| 14 | `station_registry` | 6,733 | 2.4 MB | 2.0 MB | 408 kB |
| 15 | `venues_new` | 696 | 2.4 MB | 1.1 MB | 1.3 MB |
| 16 | `session_trails` | 13,726 | 2.3 MB | 1.5 MB | 744 kB |
| 17 | `report_condition_fly_rankings` | 6,638 | 2.0 MB | 1.2 MB | 816 kB |
| 18 | `fly_water_types` | 0 | 1.7 MB | 552 kB | 1.1 MB |
| 19 | `report_seasonal_fly_rankings` | 5,166 | 1.5 MB | 888 kB | 592 kB |
| 20 | `species_hatch_calendar` | 3,841 | 1.1 MB | 520 kB | 560 kB |
| 21 | `flies` | 560 | 912 kB | 384 kB | 488 kB |
| 22 | `pattern_fly_conditions` | 2,197 | 664 kB | 464 kB | 160 kB |
| 23 | `venue_aliases` | 1,952 | 648 kB | 328 kB | 280 kB |
| 24 | `flies_legacy_20260423` | 0 | 440 kB | 264 kB | 136 kB |
| 25 | `method_aliases` | 0 | 416 kB | 160 kB | 216 kB |

`venue_slices` is 897 rows in 75 MB: almost all of it is TOAST (its JSON), not the table or its indexes.
`fishing_sessions` is 39 rows in 30 MB (19 MB table, 11 MB indexes): most likely space left by the
passport rows moved out in 285 and not yet returned (not measured further; read only).

## 2. Who depends on what

How each column was found: views from `pg_depend` / `pg_rewrite`; functions by a whole-word search of
`prosrc` in `public` (extension functions left out); triggers from `pg_trigger` on the table; policies
from `pg_policies` on the table, plus any policy on another table whose expression names it (none
found); foreign keys from `pg_constraint` in either direction (→ out of the table, ← into it). The last
column is not a database dependency: it lists code files that name the table as a quoted string
(`src/` and `supabase/functions/`, generated types and tests left out).

`reports_raw` **does not exist** in the database (it is only a name in `clear_table`'s allow-list).

| table | rows | total | views | functions (name in body) | triggers on it | policies | foreign keys | named as a quoted string in code |
|---|---:|---:|---|---|---|---|---|---|
| `_bak_267_rod_index` | 23 | 8.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_267_species` | 22 | 16.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_269_home_summaries` | 13 | 24.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_270_summaries` | 36 | 72.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_276_session_owner` | 3 | 8.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_276_test_sessions` | 2 | 16.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_279_ids` | 13 | 24.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_279_session_summaries` | 13 | 24.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_279_session_trails` | 649 | 128 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_279_sessions` | 13 | 16.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `_bak_279_venue_stats` | 5 | 16.0 kB | — | — | — | none (RLS on, no policy) | — | — |
| `catch_return_fish` | 164,913 | 25.8 MB | — | — | — | none (RLS on, no policy) | → `catch_return_fish.catch_return_fish_return_id_fkey`: FOREIGN KEY (return_id) REFERENCES catch_returns(id) ON DELETE CASCADE | admin-dump-diary |
| `catch_returns` | 43,905 | 43.0 MB | — | — | — | none (RLS on, no policy) | ← `catch_return_fish.catch_return_fish_return_id_fkey`: FOREIGN KEY (return_id) REFERENCES catch_returns(id) ON DELETE CASCADE | admin-dump-diary |
| `colours` | 0 | 48.0 kB | — | — | — | Public read ref_colours (SELECT, public, `true`) | — | src/utils/enrichFlies.ts src/pages/AdminUpload.tsx |
| `flies_legacy_20260423` | 0 | 440 kB | — | — | — | Public read ref_flies (SELECT, public, `true`) | → `flies_legacy_20260423.flies_fly_type_id_fkey`: FOREIGN KEY (fly_type_id) REFERENCES fly_types(fly_type_id) | — |
| `fly_suitability_truth` | 0 | 6.0 MB | — | — | — | Public can read fly suitability truth (SELECT, public, `true`) | — | admin-upsert upload-analysis |
| `report_condition_fly_rankings` | 6,638 | 2.0 MB | — | `clear_table` | — | Public read report_condition_fly_rankings (SELECT, public, `true`) | — | upload-analysis admin-upsert |
| `report_method_rankings` | 794 | 384 kB | — | `clear_table`, `sync_report_method_aliases`, `sync_stage` | `report_method_rankings_sync_aliases` | Public read report_method_rankings (SELECT, public, `true`) | — | upload-analysis src/pages/VenueDetail.tsx |
| `report_seasonal_fly_rankings` | 5,166 | 1.5 MB | — | `clear_table` | — | Public read report_seasonal_fly_rankings (SELECT, public, `true`) | — | upload-analysis src/pages/VenueDetail.tsx get-venue-advice admin-upsert |
| `reports_enriched` | 7,361 | 9.2 MB | `model_inputs_ready`, `report_weather_summary` | `reject_future_report_date` | `trg_reject_future_report_date` | Anyone can view fishing reports (SELECT, public, `true`) | — | get-fishing-advice get-ai-advice-v2 admin-upsert upload-fishing-reports src/pages/AdminDbStatus.tsx |
| `river_advice_confidence` | 0 | 32.0 kB | — | `clear_table` | — | Public read river_advice_confidence (SELECT, public, `true`) | — | upload-analysis |
| `river_condition_modifiers` | 0 | 64.0 kB | — | `clear_table` | — | Public read river_condition_modifiers (SELECT, public, `true`) | — | upload-analysis admin-upsert |
| `river_fly_recommendations` | 383 | 192 kB | — | `clear_table` | — | Public read river_fly_recommendations (SELECT, public, `true`) | — | upload-analysis |
| `river_recommendation_lookup` | 681 | 328 kB | — | `clear_table` | — | Public read river_recommendation_lookup (SELECT, public, `true`) | — | upload-analysis |
| `river_regional_defaults` | 0 | 64.0 kB | — | `clear_table` | — | Public read river_regional_defaults (SELECT, public, `true`) | — | upload-analysis |
| `river_seasonal_baselines` | 513 | 208 kB | — | `clear_table` | — | Public read river_seasonal_baselines (SELECT, public, `true`) | — | admin-upsert upload-analysis |
| `river_seasonal_flies` | 0 | 72.0 kB | — | `clear_table` | — | Public read river_seasonal_flies (SELECT, public, `true`) | — | upload-analysis |
| `river_section_profiles` | 0 | 32.0 kB | — | `clear_table` | — | Public read river_section_profiles (SELECT, public, `true`) | — | upload-analysis |
| `river_species_composition` | 0 | 64.0 kB | — | `clear_table` | — | Public read river_species_composition (SELECT, public, `true`) | — | upload-analysis |
| `stillwater_advice_confidence` | 36 | 32.0 kB | — | `clear_table` | — | Public read stillwater_advice_confidence (SELECT, public, `true`) | — | upload-analysis |
| `stillwater_condition_modifiers` | 210 | 128 kB | — | `clear_table` | — | Public read stillwater_condition_modifiers (SELECT, public, `true`) | — | upload-analysis admin-upsert |
| `stillwater_fly_rankings` | 299 | 144 kB | — | `clear_table` | — | Public read stillwater_fly_rankings (SELECT, public, `true`) | — | upload-analysis |
| `stillwater_fly_recommendations` | 215 | 112 kB | — | `clear_table` | — | Public read stillwater_fly_recommendations (SELECT, public, `true`) | — | upload-analysis |
| `stillwater_seasonal_baselines` | 200 | 120 kB | — | `clear_table` | — | Public read stillwater_seasonal_baselines (SELECT, public, `true`) | — | upload-analysis |
| `stillwater_venue_profiles` | 36 | 32.0 kB | — | `clear_table` | — | Public read stillwater_venue_profiles (SELECT, public, `true`) | — | upload-analysis |
| `venue_metadata` | 0 | 112 kB | — | — | — | Anyone can view venues (SELECT, public, `true`) | — | src/pages/AdminDbStatus.tsx src/pages/AdminUpload.tsx |
| `venues` | 0 | 56.0 kB | — | `clear_table` | — | Public read venues (SELECT, public, `true`) | — | upload-analysis request-venue/candidates.ts |
| `weather_daily` | 584,349 | 183 MB | `report_weather_summary` | — | — | Public read weather_daily (SELECT, public, `true`) | — | admin-upsert upload-environmental |
| `wt_advice_confidence` | 0 | 24.0 kB | — | `clear_table` | — | Public read wt_advice_confidence (SELECT, public, `true`) | — | upload-analysis |
| `wt_advice_profiles` | 0 | 32.0 kB | — | `clear_table` | — | Public read wt_advice_profiles (SELECT, public, `true`) | — | upload-analysis |
| `wt_condition_advice` | 127 | 136 kB | — | `clear_table` | — | Public read wt_condition_advice (SELECT, public, `true`) | — | get-venue-advice upload-analysis |
| `wt_monthly_fly_advice` | 0 | 368 kB | — | `clear_table` | — | Public read wt_monthly_fly_advice (SELECT, public, `true`) | — | upload-analysis ask-ghillie admin-upsert get-venue-advice |
| `wt_monthly_method_advice` | 0 | 144 kB | — | `clear_table` | — | Public read wt_monthly_method_advice (SELECT, public, `true`) | — | upload-analysis |
| `wt_narrative_advice` | 78 | 264 kB | — | `clear_table` | — | Public read wt_narrative_advice (SELECT, public, `true`) | — | upload-analysis |
| `wt_seasonal_overview` | 0 | 80.0 kB | — | `clear_table` | — | Public read wt_seasonal_overview (SELECT, public, `true`) | — | upload-analysis |
| `wt_where_to_fish` | 0 | 64.0 kB | — | `clear_table` | — | Public read wt_where_to_fish (SELECT, public, `true`) | — | upload-analysis |
| `youtube_atoms` | 18,581 | 12.0 MB | — | — | — | Public can read youtube atoms (SELECT, public, `true`) | — | admin-upsert upload-analysis |

Notes on the table above:

- Every function hit except three is `clear_table`, whose body is only an allow-list of names. The three
  real ones: `sync_stage` and `sync_report_method_aliases` (the 257 alias between `method` and
  `method_name` on `report_method_rankings`), and `reject_future_report_date` (trigger on
  `reports_enriched`).
- Two views read the listed tables: `report_weather_summary` (`reports_enriched` LEFT JOIN
  `weather_daily`) and `model_inputs_ready` (`reports_enriched`). Dropping `weather_daily` or
  `reports_enriched` fails until those views are dropped or rewritten. Neither view is named anywhere
  in `src/` or `supabase/functions/`.
- No foreign key points at any listed table except `catch_return_fish` → `catch_returns` (cascade).
  `flies_legacy_20260423` still holds an outgoing key to `fly_types`.
- `publish-table` (252) keeps its own register in `sync_targets` (36 rows). Of the listed tables it
  names: `catch_returns`, `catch_return_fish`, the three `report_*_rankings`, `river_fly_recommendations`,
  `river_recommendation_lookup`, `river_seasonal_baselines`, all six `stillwater_*`, `wt_condition_advice`
  and `wt_narrative_advice`. Not a catalogue dependency, so not in the table; remove the row with the table.
- Code readers that are **not** admin uploads, from the last column: `reports_enriched` is read by
  `get-ai-advice-v2` (three queries), `get-fishing-advice` and the admin status page;
  `report_seasonal_fly_rankings` by `get-venue-advice` and the venue page; `report_method_rankings` by
  the venue page; `wt_condition_advice` and `wt_monthly_fly_advice` by `get-venue-advice` (the latter
  also `get-ai-advice-v2`, `ask-ghillie`); `colours` by `enrichFlies.ts`; `venue_metadata` by two admin
  pages. `weather_daily`, `youtube_atoms` and `fly_suitability_truth` are named only by upload
  functions (`upload-environmental`, `upload-analysis`, `admin-upsert`): written, never read.
  The quoted-string search can miss a name built at run time; `venues` shows
  `request-venue/candidates.ts` only because of the word in a comment; its real hit is the allow-list
  in `upload-analysis`.

## 3. Definitions

Full SQL: [`299/definitions.md`](299/definitions.md) (the four views; `get_recent_venue_reports`,
`clear_table`, `reject_future_report_date`).

- `report_weather_summary`: `security_invoker = true`; `reports_enriched re LEFT JOIN weather_daily wd
  ON re.venue = wd.location AND re.date = wd.date`.
- `get_recent_venue_reports(p_venue text)`: SECURITY DEFINER, signed-in only (`auth.uid() IS NOT NULL`),
  reads **`harvested_events`** (not `reports_enriched`): the three newest `report_date,
  raw_text_segment` for `venue_name = p_venue`. EXECUTE: authenticated yes, anon no. It **is** in the
  repo: `drizzle/migrations/0010_close_public_reads_on_three_tables.sql` (migrations since 257 are
  under `drizzle/migrations`, not `supabase/migrations`).
- Nothing found in step 2 is missing from the repo: `clear_table`, `reject_future_report_date`,
  `model_inputs_ready`, `report_weather_summary` are in `supabase/migrations`; `sync_stage`,
  `sync_report_method_aliases` in `drizzle/migrations` (0005, 0008, 0009).

## 4. `reports_enriched`: what is returned, and who can read

`reports_enriched` has 52 columns: id, venue, date, text, rod_average, methods, flies, weather, best_spots, created_at, report_url, year, returns, fish_killed, fish_released, water_level, summary, headers, t_mean_week, wind_speed_mean_week, wind_dir_deg_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week, water_temp_week, venue_type, url, content, week_start, weather_venue, t_min_week, t_max_week, t_mean_std, wind_speed_std, wind_speed_max_week, pressure_mean_std, pressure_min_week, pressure_max_week, sunshine_hours_week, storm_days_week, t_mean_change, pressure_change, wind_speed_change, t_min_day, t_max_day, t_avg_day, precip_mm, wind_speed_mps, wind_dir_deg, wind_dir_compass, granularity, content_original.

| reader | columns of `reports_enriched` it returns |
|---|---|
| view `report_weather_summary` | venue, date, year, rod_average, methods, flies, best_spots, summary, t_mean_week, wind_speed_mean_week, wind_dir_deg_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week, water_temp_week (plus four `weather_daily` columns: t_avg_day, precip_mm, wind_speed_mps as wind_speed_ms, wind_dir_deg) |
| view `model_inputs_ready` | venue, date, year, rod_average, methods, flies, best_spots, t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week, water_temp_week (rows where rod_average is not null) |
| RPCs | **none**: no function in `public` reads `reports_enriched` (`get_recent_venue_reports` reads `harvested_events`) |
| `get-ai-advice-v2` (service role) | `venue, date, flies, methods, rod_average`; `t_mean_week, wind_speed_mean_week, precip_total_mm_week, pressure_mean_week, humidity_mean_week, date`; and `venue, date, year, rod_average, methods, flies, best_spots, summary` + the five weather means |
| `get-fishing-advice` | `venue, date, year, rod_average, methods, flies, best_spots, summary` + the five weather means |

Access today:

| table | RLS | policies | anon SELECT grant | authenticated SELECT grant | anon can read rows |
|---|---|---|---|---|---|
| `reports_enriched` | on | one: "Anyone can view fishing reports", SELECT, role `public`, `USING (true)` | yes | yes | **yes, every row and column** (also through both views, which are `security_invoker` and granted to anon) |
| `youtube_atoms` | on | one: "Public can read youtube atoms", SELECT, role `public`, `USING (true)` | yes | yes | **yes, every row and column** |

The same is true of every other listed table except the `_bak_*` tables and `catch_returns` /
`catch_return_fish` (RLS on, no policy, no grant to anon or authenticated): one public SELECT policy
`USING (true)`. Anon and authenticated also still hold the INSERT / UPDATE / DELETE table grants on
all of those public-read tables; with RLS on and no write policy they cannot write, but the grants are
the old defaults and could be revoked in the drop prompt.

## 5. Scheduled jobs and webhooks

- `pg_cron` is installed. `cron.job` holds **one** job: `auto-end-stale-diary-sessions`,
  `*/30 * * * *`, active, `SELECT count(*) FROM public.auto_end_stale_diary_sessions(12)`. It touches
  the diary tables only, none of the tables in step 2.
- Database webhooks: **none**. There is no `supabase_functions` or `net` schema (pg_net is not
  installed) and no trigger calls a function from either.
- Installed extensions: pg_cron, pg_stat_statements, pg_trgm, pgcrypto, plpgsql, supabase_vault,
  uuid-ossp.

## For Claude

1. `reports_enriched` is not unread: `get-ai-advice-v2` and `get-fishing-advice` query it. Check
   whether those paths are still called before it goes into a drop list (the PWA's venue path has used
   `get-venue-advice` since 264; Home still uses the full v2 path).
2. Two views must go (or be rewritten) before `weather_daily` or `reports_enriched` can be dropped.
3. `clear_table`'s allow-list and `sync_targets` both name tables that may be dropped; tidy them in
   the same prompt.
4. `get_recent_venue_reports` is in `drizzle/migrations/0010`; the review looked only in
   `supabase/migrations`.
5. Five real `venue_requests` rows arrived from one account's phone at 16:43 UTC today (`pending`,
   source `phone`: "May" and four "Upland Llyns Summer"). They look like queued advice labels rather
   than waters; not touched.
