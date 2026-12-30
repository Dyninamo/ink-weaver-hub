# 330 response

- Changed `_shared/test_inputs.ts`, `admin-upsert/test_inputs_guard.ts`, `admin-upsert/index.ts`, `get-venue-advice/index.ts`, and `get-river-conditions/index.ts` under `supabase/functions/`. Fixture lookup is once per request; stored inputs merge field-by-field with request inputs. Both services validate test dates, and real callers silently ignore test fields. Advice uses the 20,000/day test-login build quota even without overrides; overridden advice never generates prose or saves queries. River overrides reuse the existing inference before gauge/rain fetches.
- Added `_shared/test_inputs.test.ts`, `_shared/test_inputs_wiring.test.ts`, and `supabase/tests/330_advice_test_inputs.sql`; updated `src/lib/prompt314.test.ts` to execute both quota branches. Tracking and function architecture rules updated; generated database types refreshed.
- Applied `0067_330_advice_test_inputs.sql` and `0068_330_test_input_access_regressions.sql`. No policies; PUBLIC/anon/authenticated revoked; service_role granted. Access regression executes SELECT and INSERT as both restricted roles and verifies rejection, without retaining rows.

## Migration SQL

```sql
CREATE TABLE public.advice_test_inputs (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true,
 label text,
 test_date date,
 test_weather jsonb,
 test_river jsonb,
 updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.advice_test_inputs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.advice_test_inputs TO service_role;
ALTER TABLE public.advice_test_inputs ENABLE ROW LEVEL SECURITY;```

The second migration executes the exact assertions in `supabase/tests/330_advice_test_inputs.sql`.

## Answers

1. No required Weather fields were unavailable. Mean/target air temperature and sun anchors are calculated; pressure uses `advicePressure`. Omitted wind direction and cloud cover become null; past air mean defaults to the day's unrounded mean; precipitation series defaults to `[precip_mm]`. Daily average temperature/wind rounding matches the existing forecast shape. Latitude/longitude use the venue; missing coordinates use 0 only for synthetic sun anchors (test input path only).
2. Yes: `get-ai-advice-v2` independently reads MET through `getMet`, including its `sections_only` path used beside `/results` venue advice; Home also uses full v2. `get-weather-forecast`, called by `src/services/weatherService.ts`, independently reads forecasts. Neither was changed by this prompt, so those parts do not inherit stored scenario inputs. `ask-ghillie` gets venue facts through `get-venue-advice`, not a separate forecast; its follow-up paid prose and its own date gate remain outside these two scenario handlers. A full-screen scenario audit must account for these remaining paths.

## Verification and differences

- Server: `deno test --allow-read supabase/functions/` — **126 passed** (37 new tests). App: `bun run test -- --maxWorkers=2` — **423 passed**. Platform typecheck clean; independent review: 0 critical / 0 high. All three changed services deployed, including the final strict-enum validation.
- No browser checks, signed-in/live service calls, paid AI calls or mail sends. Claude's live probes remain outstanding.
- Extra validation: calendar-valid date bounds, precipitation series ending in `precip_mm`, enum values must be strings, admin conflict key must be `user_id`, and admin rows reject unknown columns/invalid optional metadata. Explicit request null clears that stored field for this request. Invalid fixture inputs return 400; fixture lookup errors log and fail closed. SQL additionally revokes PUBLIC and grants service_role explicitly.
- Master must add `advice_test_inputs` (owner legacy) to `config/supabase_tables.yaml` now that the table exists. That master configuration file is not present here. No app screens or sign-in changed.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
