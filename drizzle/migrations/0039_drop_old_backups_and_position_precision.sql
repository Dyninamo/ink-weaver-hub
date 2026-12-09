-- 290 (278): 277 confirmed by master; the backup is no longer needed.
drop table if exists public._bak_277_bain_sessions;
-- 290: owner's decision 2026-12-09; 276 and 279 verified live.
drop table if exists public._bak_276_test_events;
drop table if exists public._bak_279_session_events;

-- 290 (283 Task 1): positions stored to full precision. Widening only; no value changes.
alter table public.session_events            alter column latitude type double precision, alter column longitude type double precision;
alter table public.venues_new                alter column latitude type double precision, alter column longitude type double precision;
alter table public.venues                    alter column latitude type double precision, alter column longitude type double precision;
alter table public.venue_spots               alter column latitude type double precision, alter column longitude type double precision;
alter table public.venue_clubs               alter column latitude type double precision, alter column longitude type double precision;
alter table public.station_registry          alter column latitude type double precision, alter column longitude type double precision;
alter table public.report_venue_profiles     alter column latitude type double precision, alter column longitude type double precision;
alter table public.stillwater_venue_profiles alter column lat type double precision,      alter column lng type double precision;
alter table public.weather_youtube           alter column latitude type double precision, alter column longitude type double precision;
alter table public.notable_fish              alter column exif_latitude type double precision, alter column exif_longitude type double precision;
alter table public.user_venue_submissions    alter column submitted_latitude type double precision, alter column submitted_longitude type double precision;