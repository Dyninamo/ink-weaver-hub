create table if not exists public.outbound_email_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  function_name text not null,
  recipient text not null,
  sent_at timestamptz not null default now()
);
grant all on public.outbound_email_log to service_role;
create index if not exists outbound_email_log_user_sent
  on public.outbound_email_log (user_id, sent_at desc);
alter table public.outbound_email_log enable row level security;
-- no policies: service role only