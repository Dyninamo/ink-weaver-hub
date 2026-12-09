-- 287: a passport return says whether it was a blank (owner's decision 2026-12-09).
alter table public.catch_returns
  add column if not exists outcome text
  check (outcome in ('Blank', 'Fished'));

update public.catch_returns
   set outcome = case when blank_event_id is not null then 'Blank' else 'Fished' end
 where outcome is null;

comment on column public.catch_returns.outcome is
  '287: Blank (fished, caught nothing; blank_* name the fly/method/line) or Fished. Set by master.';

-- 285 left source_id nullable for one probe row; master's publish removed it on 2026-12-09.
-- Only if none is left (the statement fails otherwise; then report the rows and stop):
alter table public.catch_returns alter column source_id set not null;