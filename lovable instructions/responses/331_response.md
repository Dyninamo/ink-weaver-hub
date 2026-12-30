# 331 response

- Added `supabase/functions/_shared/test_forecast.ts` and `test_forecast.test.ts`; changed `get-weather-forecast/index.ts` and `get-ai-advice-v2/index.ts`. Both deployed. No migration, screen or sign-in change. Updated `supabase/functions/AGENTS.md`, `roadmap.md` and project memory.

## Answers

1. Labels showing the picked date rather than the answer's date (not changed):
   - `/queries`: the note under the card header, "Showing …" / "No date in your question - showing today (…)" (`dateNoteFor(parsed)`), also on the no-venue answer; and the out-of-window message, which can refuse a question before any request is sent.
   - `/results`, Home and older non-card answers: the date under the page heading (`state.date`).
   - `/results`, venue and Home: the date in the Order Flies window and in its copied text (`tripDate`).
   - Dashboard: the date picker/quick-date buttons, where the choice is made.
   - The advice card's own header, its month headings and "Your record here" use the answer's date. The season beside the Home date comes from the answer, so it can disagree with that date. The dashboard's recent list shows `query_date`, but test answers are not saved.
2. Yes, one: `get-river-conditions`, called by `get-venue-advice`, still reads real rain (Open-Meteo past week, MET ahead) and real gauges when there is no `test_river`, even with `test_weather`. **Set `test_river` as well in river scenarios.** With a `test_date` or partial scenario, any part not supplied is still real: `get-venue-advice` reads MET / Open-Meteo without `test_weather`. No other forecast read is left: the "Forecast for the days ahead" strip uses `get-weather-forecast`, `ask-ghillie` follows `get-venue-advice`, and `get-fishing-advice` reads no weather. The diary Ghillie can carry the session's recorded weather when there is no venue advice; that is not a forecast.

## Tests

- Server: `deno test --allow-read supabase/functions/` — **136 passed** (10 new). App: `bun run test -- --maxWorkers=2` — **423 passed**. Platform typecheck clean; review 0 critical / 0 high.
- The new tests run both whole handlers with stub clients: no MET read with test weather; no Claude, quota or `queries` insert with any test input (venue and Home); a non-test caller's answer is equal with and without test fields; invalid inputs give 400.
- No live or signed-in calls. Claude's live probes remain.

## Differences and choices

- Home returns its computed parts (`advice: null`), not a 400: on an error the app falls back to `get-fishing-advice`, which makes a paid call. Home's weather block uses the test weather. An explicit `sections_only` for Home is still a 400.
- `get-weather-forecast` also adds the marker, with `weather: false`, when only a `test_date` was used, because the answer may be for a day the app did not ask for. A past `test_date` without test weather gets the existing "Date cannot be in the past" 400.
- `river` in both markers is always false: neither function uses the river state. In `get-ai-advice-v2`, `weather` is false when an admin override won.
- Rain chance and humidity are null in the `get-weather-forecast` test answer (not in the test weather). `source: "test"` is in the v2 answer's `weather` and in `debug.forecast_used`.
- In `get-ai-advice-v2` any stored test input, even river only, stops the Claude call and saving.

Credits used by this prompt: not visible
Credits remaining on the account: not visible
