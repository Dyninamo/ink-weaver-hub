# 247 — Per-user AI quotas and caching, weather function gates, share-link lookup RPC

**Date:** 2026-10-05
**Origin:** Project review (`docs/PROJECT_REVIEW_2026-10.pdf`), items S3, S6 and S7.
Follows 246. Read from the mirror at `5c2df98`.

Four tasks. **Do every task.** Change nothing else. Reply with the checklist at the
bottom, filled in.

---

## Task 1 — one atomic per-user daily quota for the paid AI calls

### Problem

Any signed-in user can call these in a loop and run up the bill. None has a per-user
limit, and only `get-venue-advice` caches.

| Function | Paid call |
|---|---|
| `get-ai-advice-v2` | up to 2× Anthropic (`callAnthropic`, 2,048 max tokens each) |
| `get-fishing-advice` | Lovable AI gateway (`ai.gateway.lovable.dev`) |
| `ask-ghillie` | 1× Anthropic per question |

### Required change

**Migration:**

```sql
create table if not exists public.ai_usage_daily (
  user_id uuid not null,
  function_name text not null,
  day date not null default (now() at time zone 'utc')::date,
  calls integer not null default 0,
  primary key (user_id, function_name, day)
);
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
```

**Shared helper:** `supabase/functions/_shared/ai_quota.ts`:

```ts
export async function consumeAiQuota(admin: SupabaseClient, userId: string,
                                     fn: string, limit: number): Promise<boolean> {
  const { data, error } = await admin.rpc("consume_ai_quota",
    { p_user: userId, p_function: fn, p_limit: limit });
  if (error) { console.error("quota rpc failed", error); return false; } // fail closed
  return data === true;
}
```

Call it **immediately before** the paid API call, never at the top of the function, so a
cache hit or a validation error costs no quota. If it returns false, respond 429
`{"error":"Daily limit reached - try again tomorrow"}`.

| Function | `fn` | Daily limit |
|---|---|---|
| `get-ai-advice-v2` | `"get-ai-advice-v2"` | 20 |
| `get-fishing-advice` | `"get-fishing-advice"` | 20 |
| `ask-ghillie` | `"ask-ghillie"` | 30 |

In `get-ai-advice-v2`, the two Anthropic calls count as **one** quota unit: consume once,
before the first call. Do not consume when `skip_ai` is true.

### Caching (`ask-ghillie` only, in this prompt)

`ask-ghillie` already writes `cached_until` (6 hours) on `user_queries` but never reads
it. Before the quota check and the Anthropic call, look for a row from the same user with
the same normalised question (`lower(trim(question))`), the same `venue_id` (or both
null), the same `surface`, and `cached_until > now()`. If one exists, return it in the
normal response shape with `cached: true`. Do not insert a new row and do not consume
quota.

### Error text

`ask-ghillie`'s catch block returns `(err as Error).message`, which can include
Anthropic's error body. Return `{"error":"Internal error"}` and keep the detail in
`console.error`.

---

## Task 2 — `get-weather-forecast`: require a signed-in user

It has no auth and `verify_jwt = false`, it calls OpenWeather, and its error response
includes `details: errorMessage`. Its only caller is `src/services/weatherService.ts`,
via `supabase.functions.invoke`, which sends the user's token.

- Add `requireUser(req, corsHeaders)` as the first thing after OPTIONS.
- Remove the `details` field from the error response.
- Leave `verify_jwt = false` in `config.toml`, because `requireUser` does the check
  itself, as in the other functions.

---

## Task 3 — `poll-session-weather`: no polling of ownerless sessions

At `poll-session-weather/index.ts:60` the owner check is

```ts
if ((session as any).user_id && (session as any).user_id !== user.id)
```

so a session with a NULL `user_id` (every imported passport session) can be polled by
any signed-in user, which spends OpenWeather calls. Change it to:

```ts
if ((session as any).user_id !== user.id)
```

Also replace the responses that return `owm.message` and `updateErr.message`
(`:129`, `:165`) with generic messages, and log the details.

---

## Task 4 — share-link lookup RPC, and switch the PWA to it

### Problem

The policy `share_links_public_read ... USING (true)` lets anyone holding the public anon
key list **every** share link (`select=*`): `profile_id`, `session_id` and the card
snapshot with display names and venues. Expiry is not enforced on read.

### Required change (this prompt)

1. Migration: a lookup-by-token function that enforces expiry.

   ```sql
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
   ```

2. `src/pages/SessionShareView.tsx`: replace the direct
   `.from("share_links") ... .eq("token", ...)` read with
   `supabase.rpc("get_share_link", { p_token: token })`, taking the first row. Treat
   "no row" exactly as "not found" is treated today.

3. **Do NOT drop or change the `share_links_public_read` policy in this prompt.** The
   Cloudflare share worker, deployed separately, still reads the table directly. It is
   being switched to the RPC on the master side first. A follow-up prompt will drop the
   policy once the worker is live on the RPC.

---

## Reply checklist (fill in every line)

- [ ] T1 migration: `ai_usage_daily` + `consume_ai_quota()` (security definer, revoked from anon/authenticated); `_shared/ai_quota.ts`
- [ ] T1 quota consumed just before the paid call in `get-ai-advice-v2` (once; not when `skip_ai`), `get-fishing-advice` and `ask-ghillie`; 429 when exhausted
- [ ] T1 `ask-ghillie` reads its own `cached_until` cache before quota and before Anthropic; generic 500
- [ ] T2 `get-weather-forecast` `requireUser`; no `details` in errors
- [ ] T3 `poll-session-weather` strict owner check; generic errors
- [ ] T4 `get_share_link()` RPC; `SessionShareView.tsx` uses it; `share_links_public_read` left **unchanged**
- [ ] List every file changed and each migration filename

---

## Verification (master side, after the reply; not for Lovable)

Pull `ink-weaver-hub`, grep a marker per task in the deployed source, then probe:
- `ask-ghillie` twice with the same question → the second response has `cached: true`.
- Call the function 31 times in a day → the 31st returns 429. Use a test account, not Nick's.
- `get-weather-forecast` with no credentials → 401.
- `poll-session-weather` on a NULL-owner session → 403.
- `rpc/get_share_link` with a valid token → 1 row; with an expired token → 0 rows.
