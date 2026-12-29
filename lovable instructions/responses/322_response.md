# 322 — Seasonal weather rules and venue hatches

Applied and deployed `get-venue-advice`. No screen changes, live calls or test-login checks.

## Files
- `drizzle/migrations/0066_322_weather_rule_months.sql` (generated types refreshed).
- `supabase/functions/get-venue-advice/index.ts`: condition fetch limit 200, target-month rule filtering, venue slice hatch-name filtering. Empty/missing hatch names retain the water-type fallback. Closed-water suppression and `requireUser` unchanged.
- `supabase/functions/_shared/rule_months.test.ts`: master's 11 cases and four deployed-filter regression tests.
- Master's `rule_months.ts` and `rule_month_cases.json` unchanged.

## Migration SQL
Old primary key name: `wt_condition_advice_pkey` (confirmed before applying).

```sql
ALTER TABLE public.wt_condition_advice ADD COLUMN IF NOT EXISTS months text NOT NULL DEFAULT '';
ALTER TABLE public.wt_condition_advice DROP CONSTRAINT wt_condition_advice_pkey;
ALTER TABLE public.wt_condition_advice ADD PRIMARY KEY (water_type_id, condition_type, condition_value, months);
```

Read-back: new key includes `months`; all 127 existing rows remain with `months = ''`. RLS, read policy and upload-analysis unchanged. The migration ran without a separate approval card.

## Verification
- `deno test --allow-read supabase/functions/_shared/`: 47 passed, 0 failed; month fixture 11/11, plan fixture 81/81.
- `bun run test --maxWorkers=2`: 402 passed.
- Platform typecheck: build OK. `git diff --check`: clean.
- Independent review: 0 critical/high findings.
- Deployed `get-venue-advice`; live behaviour deliberately not exercised.

Differences: added regression tests executing the deployed filtering block alongside the required fixture test. No implementation deviations. Master must publish seasonal rule rows; Claude's live probes remain outstanding.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
