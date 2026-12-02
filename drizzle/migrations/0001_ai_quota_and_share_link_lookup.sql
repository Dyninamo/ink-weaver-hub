create table if not exists public.ai_usage_daily (
  user_id uuid not null,
  function_name text not null,
  day date not null default (now() at time zone 'utc')::date,
  calls integer not null default 0,
  primary key (user_id, function_name, day)
);
grant all on public.ai_usage_daily to service_role;
alter table public.ai_usage_daily enable row level security;
-- no policies: service role only

-- Atomic check-and-increment. Returns true if the call is allowed.
-- Never read-modify-write this counter from TypeScript.
create or replace function public.consume_ai_quota(p_user uuid, p_function text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_calls integer;
begin
  insert into ai_usage_daily (user_id, function_name, day, calls)
  values (p_user, p_function, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, function_name, day)
  do update set calls = ai_usage_daily.calls + 1
     where ai_usage_daily.calls < p_limit
  returning calls into v_calls;
  return v_calls is not null;
end $$;
revoke all on function public.consume_ai_quota(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, integer) to service_role;

create or replace function public.get_share_link(p_token text)
returns setof public.share_links
language sql
stable
security definer
set search_path = public
as $$
  select * from share_links
  where token = p_token
    and (expires_at is null or expires_at > now())
  limit 1
$$;
grant execute on function public.get_share_link(text) to anon, authenticated;