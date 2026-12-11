-- 314: get-venue-advice no longer caches answers; remove its stale rows. The table stays.
DELETE FROM public.query_cache WHERE cache_key LIKE 'venue-advice-%';