# 260 — `get-venue-advice`: never serve cached advice without its prose to a caller who asked for prose

**Date:** 2026-12-07
**Status:** drafted, **not applied**. Nothing below is live until Lovable applies it
and the checks under "Verify" pass.
**Origin:** found while verifying 259. The cache key is
`venue-advice-${venueId || venueName}-${date}-${premium}`. It leaves out `include_prose`, so one
request with `include_prose: false` caches a response whose `prose` is `null`, and for the next
6 hours every caller asking for the same venue and date gets that response, with no advice text.
Seen live on 2026-12-07: a signed-in call for Grafham Water on 2026-12-08 with prose returned
`prose` empty, because an earlier no-prose call had filled the cache. The same happens when the
AI call fails (non-OK response or exception): the response is cached with `prose: null`. Read from
the mirror at `3772cdd` (after 259).

One file: `supabase/functions/get-venue-advice/index.ts`. **Two small changes, nothing else.**
Do not change any other function, table, migration or PWA page, the expiry (6 hours), the prose
model or prompt, or the 259 wind code.

## Task 1 — put `include_prose` in the cache key

Change the `cacheKey` line to:

```ts
    const cacheKey = `venue-advice-${venueId || venueName}-${date}-${premium}-${includeProse ? 'prose' : 'data'}`
```

`includeProse` is already defined above it (line 96). Old keys simply stop matching and expire
by themselves within 6 hours; nothing needs deleting.

## Task 2 — do not cache a prose request whose prose failed

Wrap the `query_cache` upsert (the `/* ── cache the response ── */` block) so it is skipped when
prose was asked for and none was produced:

```ts
    /* ── cache the response ── */
    // A prose request whose prose failed is returned but not cached, so the next call retries the
    // AI rather than serving empty advice for 6 hours.
    if (!includeProse || structured.prose) {
      const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString()
      await sb.from('query_cache').upsert({
        cache_key: cacheKey,
        response_data: structured,
        expires_at: expiresAt,
      }, { onConflict: 'cache_key' })
    }
```

The response itself is returned exactly as now.

## Verify

- Deployed source: `grep -n "'prose' : 'data'" supabase/functions/get-venue-advice/index.ts`
  finds the cache key, and `grep -n "!includeProse || structured.prose"` finds the guard.
- Runtime (Claude runs this with a test account; say if you cannot sign in): for one venue and a
  date nobody has asked for, call once with `include_prose: false`, then once with
  `include_prose: true`. The second response must carry non-empty `prose`.
- No creds → 401, as before.
