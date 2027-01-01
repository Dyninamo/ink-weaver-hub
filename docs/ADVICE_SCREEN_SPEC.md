# Advice screen spec (the Ghillie) - both apps

**Date:** 2026-12-11. **Status:** agreed design; phone built to it 2026-12-11, PWA by Lovable 312.
**Rule (Nick, 2026-12-11):** "all platforms act the same unless accounting for screen size." This
file is the one description of the advice screen. A change to the screen is made here first, then
on the phone and in a Lovable prompt in the same piece of work.

**343 (supersedes 338):** High water on every river type, rising or falling, and rising water show wading warnings, not prohibitions. Show the edge-marking line alongside them; keep the fishing plan. The river card shows the latest reading and movement from three-hour blocks, not a seven-day difference.

**340:** Read of the day is one sourced line per topic (river, rain, wind, light, air), chosen from the classified day and the family of water. No line is shown where the research supports none.

**341:** Immediately above the Tactical plan, `changed_today` shows up to three small chips headed “Changed for today”. In Top flies, a fly named in `flies_today` also shows its hook size (“size 10-12”) and weight (“tungsten”) in small text; an absent value shows nothing. **342:** `flies_today` covers the water’s own list (`venue_flies`) when it has one, else the recommended flies; a plan row in `changed_today` reads “{row name}: changed for today”, with no times. Neither shows on a closed water, a river stop or an older saved answer.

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

**One matcher:** `venueQueryCore.ts` (phone `src/location/venueQueryCore.ts`, PWA
`src/lib/shared/venueQueryCore.ts`, with its `queryStopwords.ts`), copied unchanged. The caller
passes the listed venues with `setVenueList(...)`, then `extractVenueName(question)` returns a
venue name or null. It handles short names ("grafham", "rutland"), rivers from one word ("test at
stockbridge", "the dee"), two-word beats ("upper irfon"), typing slips ("pittsford") and refuses
ordinary words ("chatton lakes" is Chatton, never a venue called "Lakes").

## 4. The card: sections in this order

Each section appears only when it has content. Same headings, same order, both apps.

| # | Section | From the service answer |
|---|---|---|
| Safety | **All safety lines, in service order**, then plain species note; never collapsed or truncated. Stop strongest warning, warning amber, safety/note plain; bold title then text. | `safety_lines`, `species_note` |
| 0 | **Header:** venue name; date · county · water kind; date note | `venue`, `date`, `plan_kind` |
| 1 | **Notices:** offline / saved copy / forecast unavailable / weather credit | `forecast_note`, `weather_credit` |
| 2 | **Ghillie says:** the answer to the question; then **Try this** chips; confidence | `ask-ghillie` |
| 3 | **Season and rules:** "Closed until 22 March" and **Fishery rules** line | `plan_message`, `season_status`, `rules_line` |
| 4 | **Conditions:** temperature range and mean, wind (mph, from), cloud, pressure, Precip, sun | `weather` |
| 5 | **River conditions:** level, flow, Rain (7d), rain ahead, state, gauge; rain-estimate note when band_source is rain and band is not unknown | `river_conditions`, `river_note` |
| 6 | **Read of the day** | `read_text` |
| 7 | **Tactical plan:** per row: time window and name; Rig; Flies; Where; Why; Note | `tactical_plan` |
| 8 | **Top flies for MONTH:** up to 12, rating pill; numeric score to one decimal and positive venue-atom count | `venue_flies` |
| 9 | **Where to fish today:** up to 10 named spots | `top_spots` |
| 10 | **Hatches in MONTH** | `monthly_hatches` |
| 11 | **MONTH on this water type** | `monthly_narrative` |
| 12 | **Venue notes** | `venue_tips` (up to 6) |
| 13 | **Anglers' diaries here** (shared counts by month, thin-session note, flies, methods, best timed hours; map on wide screens only; shown even for null detail) | `diary_detail` |
| 14 | **Footer:** confidence tier, reports only when at least one, score, data date | `confidence_tier`, `n_reports`, `confidence_score`, `slice_built_at` |

**336:** Tactical rows use the classified day’s variants. Under the label, `expect: hard` shows “A hard day for this: keep at it or try the next row.”; `good` shows “Conditions suit this today.”; fair/null/absent shows nothing. Under the plan, show every `plan_dropped` reason unchanged as a muted “Not today: {reason}” line, even if no rows remain. Older answers without these fields add nothing. Phone rendering remains Claude’s follow-up.

**334:** A river with beats shows “Advice for the {name} as a whole. Pick a beat for its own rules and season.” as a plain note immediately under safety/species lines. River search always offers the whole river; only fresh, accurate, unambiguous device GPS suggests a beat, matching the phone.

**333:** Safety and species lines precede the date/header. An empty tactical plan with a message shows that message. Migratory-only days explain the open salmon/sea-trout season without a trout plan or a plain “Closed” label. Phone display follows in Claude’s phone work.

**Closed cards:** no safety lines; only header, closure notice, Fishery rules and Venue notes. No forecast notice, Ghillie, conditions, plan, flies, diaries or footer.

**Diary wording:** `diaryLines.ts` supplies the phone's shared-diary summary, thin-data warning, fly counts, methods and timed-hours sentences.

**Units and words:** wind in mph (stored m/s; `Database/wind_units.py` bands), temperatures in °C
to one decimal, times 24-hour HH:MM local, no internal codes on screen.

## 5. Screen size is the only allowed difference

- Narrow (phone, PWA on a phone): one column; sections 7-12 may start folded after the first
  three plan rows.
- Wide (PWA on a computer): two columns allowed (plan and flies beside conditions); the catches map
  in section 13.
- Everything else (content, order, headings, wording, units) is identical.

## 6. How it looks (both apps, same tokens)

Colours are the house tokens both apps already have (phone `src/design-system/tokens.ts`, PWA
`src/styles/tokens.css`: `--paper-*`, `--ink-*`, `--gild-*`, `--rose-*`, day and dusk). The phone's
card (`FishingDiary/src/components/AdviceQuery.tsx`, styles at the end) is the reference.

- **One card, not a stack of cards:** background paper-50, 1 px paper-200 border, **3 px gild-500
  left border**, radius 6, padding 20. Sections inside are separated by a 1 px paper-200 rule with
  16 px above and 14 px below; no boxes around sections.
- **Header:** venue name 22 px bold ink-900; subtitle (date · county · water kind) 12 px gild-700;
  a 1 px paper-200 hairline below; the date note 12 px italic ink-700.
- **Section labels:** 10 px, bold, UPPERCASE, letter-spacing 0.14 em, ink-500, 10 px below.
- **Notices** (forecast, saved copy, offline, closed water): paper-100 strip, radius 4, 3 px left
  border (gild-500 for information; #B15A2E day / #C9704A dusk, the phone's warning colour, for offline or closed).
- **Conditions and river readings:** a paper-100 block, radius 6; rows of label (92 px wide, 12 px
  bold ink-700) and value (13 px ink-900, tabular figures), 1 px paper-200 rule between rows.
  River state line 13 px bold below the block.
- **Prose** (Ghillie says, read of the day, month notes): 14 px ink-900, line-height 1.5.
- **Tactical plan:** one paper-100 block per row (radius 6, padding 12, 8 px apart); the window and
  name 13 px bold ink-900; field labels RIG / FLIES / WHERE / WHY / NOTE 9 px extra-bold gild-700,
  letter-spacing 0.14 em; field text 12 px ink-900.
- **Top flies:** rows with the rank as "01", "02" (18 px bold paper-300, tabular), the fly 15 px
  bold ink-900, under it a rating pill (9 px extra-bold white on the rating colour, radius 3) and
  meta 11 px ink-500. Rating colours: CANONICAL #E8788A, STRONG #4A6741, MEDIUM #A8A23B, EMERGING
  #C28F5B, ANECDOTAL #6B7280, WT-ONLY #7A8AA5. A legend line under the list, 11 px italic ink-500.
- **Where to fish:** rank 13 px bold gild-700, name, mentions 11 px ink-500, rule between rows.
- **Hatches:** species bold, family and time ink-500, notes 12 px italic ink-500.
- **Footer:** centred, 11 px ink-500, above a 1 px paper-200 rule.
- Dusk theme: the same tokens' dusk values; nothing else changes.

## 7. Recent questions

Both apps keep the angler's last questions (PWA: `user_queries`; phone: local), newest first, and
re-open the card for one when tapped (re-asked, not replayed, so the plan and weather are current).

## 8. Changing this screen

Edit this file, then make the phone change and draft the Lovable prompt together, each citing the
section changed. A Lovable prompt that touches the advice screen says how the phone matches it.

## 320 Privacy and restored results
The Ghillie requires recorded ai-1 agreement before a question is sent. Declining leaves the venue card unchanged. Objectors see the phone hidden-points line instead of shared catch points. Results restores rod average, methods, diary network, personal performance and Your record here beneath the common card when data exists.

## 324 Boat or bank clarification
When boats are known to be available and the answer differs by access, the Ghillie asks instead of guessing. Both apps show **From a boat** and **From the bank**, no chips, and repeat the same question with the choice. Remember up to 30 water/day choices on this device, clear them on sign-out or deletion, and never ask again for a chosen water/day. Unknown or bank-only waters do not ask. Fishing ends at the plan's last window, not automatically at sunset.
