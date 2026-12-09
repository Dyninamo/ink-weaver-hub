# 302 — response (read only, 2026-12-09, about 17:50 UTC)

**Status:** report only. Nothing was changed: no migration, no function, no secret, no setting, no row.
The commit for 302 holds this file only. 299 was answered earlier today, so A1 and B1–B4 are not
repeated (see `299_response.md` and `299/`); A2, A3, B5 and the two tables 302 added to B1 are below.

How I looked: catalogue `SELECT`s, the function and auth logs, the secrets list (names only), the
project's address list, Lovable's published docs, one `GET` to the public auth settings address, one
`GET` to Resend, and a search of the repo.

## A. Size

**A1.** In 299: `299/sizes_all_tables.md`.

**A2.** `pg_database_size(current_database())` = **483,323,027 bytes (461 MB)**, unchanged since 299.

| Bucket | Public | Per-file limit | Objects | Bytes |
|---|---|---|---:|---:|
| `notable-fish` | no | 5 MB | 0 | 0 |
| `avatars` | yes | none set | 0 | 0 |
| `session-transcripts` | no | 5 MB | 19 | 14,393 |
| `diary-logs` | no | none set | 6 | 274,952 |

Four buckets in all, 25 objects, 289,345 bytes (0.28 MB). Sizes are the sum of each object's recorded
`size`.

**A3.** There is no Supabase plan to read: the backend is Lovable Cloud, with no Supabase dashboard or
subscription of its own. What I could read:
- Lovable plan: **Pro**, active, monthly.
- Database storage limit: **not shown to me for this project.** Lovable's docs say Cloud database
  storage is at least 8 GB and can be raised (never lowered). The health reading is "data disk 12 %
  used", which fits 8 GB (461 MB of data plus 304 MB of write-ahead log), but that is an inference.
- Storage limit: **no total limit found.** The docs give only a per-file limit (2 GB by default, up to
  5 GB); two of our buckets set their own 5 MB.

## B. What depends on what

**B1–B4.** In 299 (`299_response.md` sections 2–5, `299/definitions.md`). The two tables 302 adds:

| Table | Rows | Total | Views | Functions (name in body) | Triggers on it | Policies | Foreign keys |
|---|---:|---:|---|---|---|---|---|
| `user_presets` | 3 | 48 kB | none | `apply_rod_tree` | `user_presets_updated_at` | four owner-only (select, insert, update, delete) | → `auth.users(id)` ON DELETE CASCADE |
| `user_rod_setups` | 0 | 48 kB | none | `apply_rod_tree` | `rod_setup_updated_at` | four owner-only (select, insert, update, delete) | → `auth.users(id)` ON DELETE CASCADE |

Nothing points **at** either table by foreign key. `rod_tree_migration.old_table` holds their names as
text (a CHECK, not a key). `apply_rod_tree` only checks that an `old_id` in the map exists in the named
table for that user; it does not write them.

**B5.** Edge functions that name `user_presets` or `user_rod_setups`:

| Function | What it does with them |
|---|---|
| `admin-dump-diary` | **reads** both (they are in its table list, for master's pull) |
| `publish-table` (`apply_rod_tree` action) | accepts the two names as `old_table` in the map and passes it to SQL `apply_rod_tree`, which **reads** them to check each `old_id`; no write |

No other edge function names them, and no file under `src/` names either table (the PWA uses the rod
tree since 281). `admin-purge-test-data` does not touch them. So today nothing writes either table
from this repo.

## C. Email

**C1.** `venue_outreach` has **0 rows**: no status counts and no `error_message` values. (The one row I
added and removed for 297's check is gone.)

**C2.** `RESEND_API_KEY` **is set**. `GET https://api.resend.com/domains` with it returned **HTTP 400,
`validation_error`, "API key is invalid"**. So I could not list the domains, and I cannot say from
Resend whether `itscatching.uk` is verified. One fact about the stored value without showing it: it
does not have the form of a Resend key (those start `re_`). As it stands, every send from
`share-via-email` and `send-venue-report` would be refused by Resend whatever the DNS says. I read the
key from my own working environment, which mirrors the project's secrets; I did not make a function
print or test it.

Lovable's own email service is separate from Resend and is **not set up**: no email domain is
configured for the project or the workspace.

**C3.** **Not found.** The function log returned no lines for `share-via-email` or `send-venue-report`
(asked with no filter and with "Resend"), and the request log has no call to either in the last 30
days. The only recent call I know of is my own 297 check of `send-venue-report` at 17:33 UTC today,
which stopped before the send step by design.

**C4.**

| Function | `from` |
|---|---|
| `share-via-email` | `It's Catching <hello@itscatching.uk>` |
| `send-venue-report` | `It's Catching! <hello@itscatching.uk>` (note the `!`: the two names differ) |

No other edge function sends email (`find-venue-email` only looks an address up). Sign-in emails
(confirm, reset) are not sent by our functions: they go out from Lovable's default sender. No function
reads `MAIL_FROM`; both addresses are fixed in the code.

## D. Domain move

**D1.** **Site URL and Redirect URLs: not found.** I have no read access to those two settings (the
only auth-settings tool I have changes settings, so I did not call it), and the public settings
address does not return them. What I can say:
- The project's primary address, which Lovable uses for auth, is `https://app.itscatching.uk`.
- The app never sends a fixed address: every sign-up, reset and confirm link is built from
  `window.location.origin` (`/auth?redirect=…`, `/auth`, `/reset-password`).
- Auth requests in the last 14 days came from `https://app.itscatching.uk` and from the Lovable preview.
The owner can read both values in Lovable under Cloud → Users → Auth settings.

**D2.** From the public auth settings (`GET /auth/v1/settings`):
- **On:** email (password; email confirmation required, sign-ups open) and **Google**.
- **Off:** Apple, anonymous, phone, and every other provider.
- Magic link: the email provider allows it, but the app has no magic-link call (`signInWithOtp` is not
  used anywhere).
- Google is switched on, but **the sign-in page has no Google button**: `Auth.tsx` only uses email and
  password, and nothing imports the Google sign-in helper.
- Google callback URL: **not found** (not readable from here).

**D3.** Connected: **`app.itscatching.uk`** only (it is the primary). The other addresses are Lovable's
own (`ink-weaver-hub.lovable.app` and the preview). Per Lovable's docs a Pro project can have several
custom domains at once, one primary and the others redirecting to it, so `app.itscatching.fish` can be
added next to it (More → Domains). I did not try it.

**D4.** **Not found: no custom auth email templates exist.** The repo has no template files and no
email domain is set up, so the confirm, reset, change-email and invite emails are Lovable's defaults,
whose text I cannot read. Their links are built from the site URL and the redirect the app passes
(D1), not from text we wrote.

**D5.** `index.html`, `public/manifest.json` and the other files in `public/`: **no `itscatching`
string.** (The manifest still says "Fishing Intelligence" / "FishIntel"; `og:image` is a Google
storage address.) Outside those files, for the checklist:

| File | Text |
|---|---|
| `supabase/functions/create-share-link/index.ts` | `https://itscatching.uk/<s or g>/<token>` (fixed, no setting) |
| `supabase/functions/share-via-email/index.ts` | `PUBLIC_SITE_URL`, else `https://app.itscatching.uk` (two places); sender `hello@itscatching.uk` |
| `supabase/functions/send-venue-report/index.ts` | sender `hello@itscatching.uk` |
| `supabase/functions/get-river-conditions/index.ts` | user agent `itscatching-river-conditions/1.0 (+https://itscatching.uk)` |
| `src/pages/Settings.tsx` | `hello@itscatching.uk` (three places), export file name `itscatching-sessions-…` |

## E. Secrets (names only)

**E1.** Set: `ADMIN_API_SECRET`, `ANTHROPIC_API_KEY`, `LOVABLE_API_KEY` (managed by Lovable),
`OPENWEATHER_API_KEY`, `PUBLIC_SITE_URL`, `RESEND_API_KEY`, `TEST_LOGIN_PASSWORD_LOVABLE`. The platform
also gives every function `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and
`SUPABASE_DB_URL`.

| Name | Set |
|---|---|
| `PUBLIC_SITE_URL` | yes |
| `PUBLIC_SHARE_URL` | **no** (no function reads it either) |
| `MAIL_FROM` | **no** (no function reads it) |
| `CONTACT_EMAIL` | **no** (no function reads it) |
| `RESEND_API_KEY` | yes (but see C2) |
| `ADMIN_API_SECRET` | yes |
| `ANTHROPIC_API_KEY` | yes |
| `OPENWEATHER_API_KEY` | yes (this is the weather key's name) |

## F. Diary tables the phone writes

**F1.**

| Table | Trigger | Timing | What it does |
|---|---|---|---|
| `session_events` | `trg_272_session_events_edited_at` | BEFORE INSERT OR UPDATE, each row | for a signed-in user's direct write only: sets `edited_at` to now when the write did not set or change it; a service-role write is left alone |
| `session_events` | `trg_272_session_events_tombstone` | AFTER DELETE, each row | writes an `event` row to `diary_tombstones` when the session still exists and has an owner |
| `angler_lines` | `trg_angler_lines_retire` | AFTER UPDATE OF `retired_at`, each row | retiring a line retires its live rigs with the same time; un-retiring brings back the rigs retired at that same time |
| `angler_lines` | `trg_angler_lines_touch` | BEFORE UPDATE, each row | sets `updated_at` to now when the update did not change it |
| `angler_rigs` | `trg_angler_rigs_touch` | BEFORE UPDATE, each row | same as above |
| `session_rods` | none | | |

**F2.** `upload-diary-events` has **no allow-list of its own.** It passes each row as sent to SQL
`diary_upload_events`, which accepts **any non-generated column of `session_events`** and refuses the
whole call (`42703`, answered as 500 "upload failed") if a row carries a key that is not a column. On
the signed-in path the function removes `created_at` first; every event needs a string `id` and
`session_id`, 1 to 2,000 events per call.

Columns accepted today: `id, session_id, event_type, event_time, sort_order, species, weight_lb,
weight_oz, weight_display, length_inches, measurement_mode, fly_pattern, fly_size, rig_position, style,
rig, line_type, retrieve, flies_on_cast, spot, depth_zone, blank_confidence, blank_reason, change_from,
change_to, change_reason, got_away_stage, fly_known, size_estimate, event_temp, event_wind_speed,
event_wind_dir, event_pressure, event_conditions, is_best_fish, photo_url, notes, latitude, longitude,
fly_position_unknown, rod_index, gps_accuracy, gps_altitude, sensor_pressure_hpa, sensor_light_lux,
sensor_compass_deg, event_wind_gusts, event_rain_mm, event_cloud_pct, event_pressure_trend, quantity,
created_at (admin-secret path only), dropper_position, kept_released, gps_latitude, gps_longitude,
voice_transcript, input_method, client_event_id, edited_at, position_source`.

- **`position_source`: accepted.** Must be `gps`, `trail` or `manual` (a CHECK; anything else → 422
  naming `session_events_position_source_check`).
- **`edited_at`: accepted**, and it decides the write. An existing event is overwritten only when its
  stored `edited_at` is NULL, or the row sent carries an `edited_at` newer than the stored one;
  otherwise the row comes back in `skipped` with reason `stale`. A time more than 5 minutes in the
  future is replaced by now. So a move on the trail must send `latitude`, `longitude`,
  `position_source` **and a fresh `edited_at`**: without `edited_at` the move is skipped for any event
  that already has one.
- Only the keys sent are written, so a move can send just `id`, `session_id` and those four.

## For Claude

1. **The Resend key is refused by Resend** ("API key is invalid"). That, not only the missing DNS
   records, stops email today. The owner needs to store a real Resend key before the DNS fix can be
   tested.
2. Google sign-in is on in the backend but has no button on the sign-in page; Apple is off. The memory
   note that says "Google/Apple OAuth" is out of date.
3. `create-share-link` builds links on `https://itscatching.uk` (no `app.`), fixed in code, while
   `share-via-email` uses `PUBLIC_SITE_URL`. Both need a decision for the `.fish` move.
4. D1, the Google callback URL and the default email templates could not be read from here; the owner
   can read the first two in Lovable's Cloud settings.
5. A summary changes nothing here, but 299's dead-space remark stands: `fishing_sessions` is 39 rows in
   30 MB.
