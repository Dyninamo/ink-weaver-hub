# 312 — response (APPLIED; unit tests only, nothing called live with a login)

**Date:** 2026-12-11. Commit: the one titled "312: one advice screen on /queries and /results".

## Files changed

- `supabase/functions/ask-ghillie/index.ts` — `date`, grounding on `get-venue-advice`, `fly_month_rank`, dated cache. No read of `wt_monthly_fly_advice` is left.
- `supabase/functions/ask-ghillie/logic.ts` — new, no Deno or network use: `checkDate`, `findCacheHit`, `adviceBlock`, `closureLine`, `flyBlock`, `buildSystemPrompt`.
- `supabase/functions/ask-ghillie/logic.test.ts` — new (Deno).
- `src/components/advice/AdviceCard.tsx` — new, the one card (`AdviceCard`, `GhillieSays`); `adviceText.ts` — its words (`dateNoteFor`, labels); `AdviceCard.test.tsx`.
- `src/lib/adviceVenue.ts` — question -> venue; `adviceVenue.test.ts` (also the date note and the `advice_date.ts` hash).
- `src/pages/Queries.tsx` — rewritten as the advice screen. `src/pages/Results.tsx` — a get-venue-advice answer is shown by `AdviceCard`.
- `src/services/adviceService.ts` — type fields only. `src/layouts/AppShell.tsx` — tab label.
- `src/lib/shared/advice_date.ts`, the fixture, `docs/ADVICE_SCREEN_SPEC.md` — master's, untouched.

## Migration `0057_312_user_queries_target_date.sql`

```sql
ALTER TABLE public.user_queries ADD COLUMN IF NOT EXISTS target_date date;
```

## Bottom bar

The bar already had four tabs and the third already opened `/queries`. It is now labelled **"Advice"** (was "Queries"); no fifth tab, and `/dashboard` is not re-pointed.

## Task 1 as built

- `date` outside yesterday..16 days ahead (same UTC-day rule as get-venue-advice) -> 400 before the cache, the quota or Claude. Default: today in Europe/London.
- With a `venue_id`: `POST {SUPABASE_URL}/functions/v1/get-venue-advice` with the caller's `Authorization`, body `{ venue_id, date, include_prose: false }`, 25 s limit. The answer is written into the **system** prompt (the 1,500-character limit on the user prompt stays): venue, plan kind in words, date, closure, rules line, weather (min/max °C, `wind_max_ms` x 2.237 mph and compass point, cloud, rain, sunrise/sunset), `read_text`, every plan row (label, rig, flies, where, why, notes), 12 `venue_flies`, 10 `fly_recommendations`, 8 hatches, 6 spots.
- Closed water: the system prompt **starts** with `CLOSED: <venue> is closed to fishing on <date>. <plan_message>`.
- The advice call failing: answered from the `fly_month_rank` list (or nothing), `confidence` forced to `low`.
- No venue: archetype default as before; flies from `fly_month_rank` (`water_type_id`, month of `date`, `rank <= 10`, by `rank`).
- Cache: query adds `.eq("target_date", date)`; rows from before 312 have NULL and never match. New rows store `target_date`.
- `grounding`: `{ source: "get-venue-advice", date, venue_id, plan_kind, plan_rows, closed }`, or `{ source: "fly_month_rank", date, water_type_id, water_type, month, fly_count, archetype }`.
- Response shape kept; `date` added.

## Task 2 as built

- `/queries`: venue from the question, else the picker, else home; shown in the card header with "Venue named in your question / picked above / your home venue". Date from `parseAdviceDate`; the two note sentences as given. Both calls start together (react-query); the card shows when get-venue-advice answers; "Ghillie says" fills in, or shows "The Ghillie's written answer is not available right now."
- The question and picked venue are in the address (`?q=...&venue=...`).
- Wide screens (1024 px up): rules, conditions, river and read of the day beside plan and top flies; the catches map only there.
- Recent questions: tapping one asks it again (bin button beside each row to delete). The old "saved question" pop-up is gone.

## Tests

- Deno `ask-ghillie/logic.test.ts` 4/4 (a-d). Vitest 268/268 (13 new). Build OK. Deployed `ask-ghillie`; unsigned call 401.

## Done differently from the prompt

1. **Venue in the question.** `venue_aliases` has no client read access, and `venues_new.aliases` is empty for every venue (Grafham's only alias is "Grafham Water"), so "grafham" would match nothing. The resolver also accepts a name's distinctive part: a trailing Water/Reservoir/Lake/Loch/Fishery/Stillwater or a leading River/Loch/Llyn/Lough is dropped, and what is left must be 5+ letters and not a common word ("home", "trout", "upper" ...; "River Test" has no short form). Full names and aliases win over short forms; longest wins. Master may want the phone to use the same rule.
2. **Venue picker.** `VenueSearch` is the dashboard's whole form (date, water type, its own advice button), so the picker is a small search box over the same listed venues.
3. **`dateNoteFor`.** The phone's file is not in this repo; written from the two sentences in the prompt. A date outside the window makes no call and shows "Advice covers yesterday to 16 days ahead ...".
4. **No prose on `/queries`.** Both calls send `include_prose: false`: the spec has no prose section, it costs no paid text and no get-venue-advice quota, and both hit the same cache entry.
5. **`/results`.** Shows the same card. The service's `prose` is shown under "Ghillie says" (no chips). **Removed from the venue card there**, because the spec has no section for them: predicted rod average, top methods, diary network, "Your performance", data confidence (all from the `get-ai-advice-v2` sections call, which the dashboard still makes) and "Your record here" (`personal_record`). Say if any should come back and where in the spec.
6. **"Your catches here"** shows when `diary_detail` has month catches, month flies or any year points ("No catches logged here in December yet; 13 across the year."), with the line "From anglers who share their diary. No angler or session is shown." kept, since `diary_detail` is shared diaries, not the angler's own.
7. **Kept in Conditions:** the estimated water temperature and 310's fold-out forecast list.
8. **County** is read from the venue list on `/queries`; `/results` has none (the answer carries no county).
9. **No venue at all:** the written answer alone with a line saying so; no venue request is logged.
10. Narrow screens do not fold sections 7-12.

## Not checked

Nothing was opened in a browser or called signed in: the two calls together, the closed-water card, a river card, the picker and the wide layout are for Claude's probes. Preview only until published.

Credits used by this prompt: about 14
Credits remaining: about 25 (26.81 before the last messages)
