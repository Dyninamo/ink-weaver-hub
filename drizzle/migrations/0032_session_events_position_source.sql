alter table public.session_events
  add column if not exists position_source text
  check (position_source in ('gps', 'trail', 'manual'));
comment on column public.session_events.position_source is
  '282: gps = live fix when the event was logged; trail = placed on the session''s GPS trail '
  '(tap, time or move); manual = placed by hand off the trail. NULL = not recorded (before 282).';