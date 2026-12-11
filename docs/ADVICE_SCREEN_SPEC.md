# Advice screen spec (the Ghillie) - both apps

**Date:** 2026-12-11. **Status:** agreed design; phone built to it 2026-12-11, PWA by Lovable 312.
**Rule (Nick, 2026-12-11):** "all platforms act the same unless accounting for screen size." This
file is the one description of the advice screen. A change to the screen is made here first, then
on the phone and in a Lovable prompt in the same piece of work.

## 1. Why this exists

On 2026-12-11 the two apps answered the same question differently:

| | PWA `/queries` (before 312) | Phone "Ask your ghillie" (before this spec) |
|---|---|---|
| Venue and date | always the home venue, always today | read from the question |
| Source | `ask-ghillie`: Claude, 2-4 sentences + chips, grounded only on the old `wt_monthly_fly_advice` | a copy of the service logic run on the phone's bundle |
| Shows | a paragraph and chips | full cards: conditions, read of the day, plan, flies, spots, hatches, notes |
| Plan, rules, season, sun times | none (Claude invented "20-30 feet down") | yes |

Both now follow this spec.

## 2. One source of truth

- **Online, both apps call `get-venue-advice`** (`venue_id`, `date`) and render its answer. Nothing
  shown on the card is computed on the device when the service answered.
- **The written answer** comes from `ask-ghillie`, which grounds Claude on that same
  `get-venue-advice` answer (plan rows, venue flies, catalogue fly order, rules line, season,
  weather, read of the day, hatches). It must not contradict the card.
- **Offline (phone only):** the phone builds the card from its bundle with its local copy of the
  engine, shows "Offline: from the copy on this phone, built DATE" at the top, and shows no
  written answer ("The Ghillie's written answer needs a connection."). The last online answer
  for a venue and date is kept and shown, marked with its age, before the bundle fallback.
- **Shared code** (copied unchanged, never ported): `plan_engine.ts`, `fly_lists.ts`,
  `advice_date.ts` (question -> date; phone `src/lib/adviceDate.ts`).

## 3. Question -> venue and date

1. **Venue:** a venue named in the question (matched against the listed venues and their aliases);
   else the venue chosen in the venue picker; else the angler's home venue. The resolved venue is
   always shown in the card header, so it is never a silent assumption.
2. **Date:** read from the question by `advice_date` ("tomorrow", "Saturday", "next week", "14
   March"); default today. The card says which date it shows and why ("No date in your
   question - showing today, Friday 11 December.").
3. No venue anywhere: water-type advice (phone's generic card) and the venue request is logged.

## 4. The card: sections in this order

Each section appears only when it has content. Same headings, same order, both apps.

| # | Section | From the service answer |
|---|---|---|
| 0 | **Header:** venue name; date · county · water kind; date note | `venue`, `date`, `plan_kind` |
| 1 | **Notices:** offline / saved copy / forecast unavailable / weather credit | `forecast_note`, `weather_credit` |
| 2 | **Ghillie says:** the answer to the question; then **Try this** chips; confidence | `ask-ghillie` |
| 3 | **Season and rules:** "Closed until 22 March" and **Fishery rules** line | `plan_message`, `season_status`, `rules_line` |
| 4 | **Conditions:** temperature range and mean, wind (mph, from), cloud, pressure, rain, sun | `weather` |
| 5 | **River conditions:** level, flow, rain 7 days, rain ahead, state, gauge | `river_conditions`, `river_note` |
| 6 | **Read of the day** | `read_text` |
| 7 | **Tactical plan:** per row: time window and name; Rig; Flies; Where; Why; Note | `tactical_plan` |
| 8 | **Top flies for MONTH:** up to 12, rating pill | `venue_flies` |
| 9 | **Where to fish today:** up to 10 named spots | `top_spots` |
| 10 | **Hatches in MONTH** | `monthly_hatches` |
| 11 | **MONTH on this water type** | `monthly_narrative` |
| 12 | **Venue notes** | `venue_tips` (up to 6) |
| 13 | **Your catches here** (counts by month, flies, methods; map on wide screens only) | `diary_detail` |
| 14 | **Footer:** confidence tier, reports, score, data date | `confidence_tier`, `n_reports`, `confidence_score`, `slice_built_at` |

**Units and words:** wind in mph (stored m/s; `Database/wind_units.py` bands), temperatures in °C
to one decimal, times 24-hour HH:MM local, no internal codes on screen.

## 5. Screen size is the only allowed difference

- Narrow (phone, PWA on a phone): one column; sections 7-12 may start folded after the first
  three plan rows.
- Wide (PWA on a computer): two columns allowed (plan and flies beside conditions); the catches map
  in section 13.
- Everything else (content, order, headings, wording, units) is identical.

## 6. Recent questions

Both apps keep the angler's last questions (PWA: `user_queries`; phone: local), newest first, and
re-open the card for one when tapped (re-asked, not replayed, so the plan and weather are current).

## 7. Changing this screen

Edit this file, then make the phone change and draft the Lovable prompt together, each citing the
section changed. A Lovable prompt that touches the advice screen says how the phone matches it.
