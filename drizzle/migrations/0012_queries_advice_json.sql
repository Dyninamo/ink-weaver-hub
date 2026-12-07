-- 264: the whole structured answer, so a reopened query shows the full card (review item 233).
alter table public.queries add column if not exists advice_json jsonb;