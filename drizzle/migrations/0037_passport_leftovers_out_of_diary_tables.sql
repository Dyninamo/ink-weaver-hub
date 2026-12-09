-- 289: passport rows left fishing_sessions in 285; this kept them inactive.
drop trigger if exists fishing_sessions_passport_inactive on public.fishing_sessions;
drop function if exists public.fishing_sessions_enforce_passport_inactive();

-- Indexes for passport-only queries (area, angler name/location); no diary query uses them.
drop index if exists public.idx_sessions_area;
drop index if exists public.idx_sessions_angler;

-- Passport rows never come back into the diary table.
alter table public.fishing_sessions
  add constraint fishing_sessions_no_passport check (source is distinct from 'passport');