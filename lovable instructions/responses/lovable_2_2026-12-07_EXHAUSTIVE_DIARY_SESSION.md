# lovable_2 — Exhaustive diary session (browser run on the owner's account)

- Date: 2026-12-07, 21:52–22:11 UTC
- Requested by: Nick Dyne ("after this prompt, run a exhaustive diary session"), following prompt 266
- **No app code, database structure or function was changed.** This is a test run and a report.
- The run wrote real rows to the owner's diary. They are listed under "Test data left behind" and are **still there**, pending the owner's answer on deleting them.

## 1. How it was run

- Signed in as the owner in the sandbox browser against the development server and the live backend, phone-width screen (440 px).
- Venue: **Home (practice / no real venue)**, stillwater. Chosen to keep the test out of real venue figures; that did not work, see F2.
- Session id `5adf99f6-e616-4a12-8590-ec0faa601d88`, started 21:55, ended 22:06:41 UTC, 12 minutes.
- GPS was simulated: a walk of about 420 m starting at 52.3010, -0.3230.
- Each step ran in a fresh browser page with the stored trail carried over, so the app was in effect closed and reopened about a dozen times mid-session.
- Screens inside the live session returned an empty accessibility tree to the test tool, so those steps were judged from screenshots and from the saved rows.
- Cost: one paid AI call (Ask the ghillie).

## 2. What was exercised and passed

| Step | Result |
|---|---|
| New session form | Venue search works; Home demands a water type; "Build your rig" stays disabled until it is chosen |
| Rig builder, 6 steps (rod 7#, 9 ft, Floating, mono 9 ft 10 lb, Buzzer, 2 flies) | Works; fly picker search and the colour/weight/hook composer work; "Save this rig?" skipped |
| Session start | `fishing_sessions` and `session_rods` rows created, start GPS stored, "Session started!" |
| Catch 1: Rainbow, 2.25 lb, released, point fly | Saved as 2 lb 4 oz |
| Catch 2: Brown Trout, 18 in (length mode), kept, top dropper | Saved; retrieve and depth carried over from catch 1 |
| Lost fish: at the net, fly unsure, note | Saved (`got_away`, `fly_position_unknown`) |
| Blank: Had follows, Wrong depth, note | Saved |
| Changes: line, style, depth, retrieve, droppers, fly (new middle dropper), leader | All seven saved with reasons; rod row updated for line, style, droppers, flies |
| Change spot | **Could not be saved** (F6) |
| Venue switcher | Opened, filtered, closed without switching |
| Ask the ghillie | 200; narrative and four suggestions shown; daily quota row `ask-ghillie` = 1 |
| End session | Confirm screen correct (2 caught, 1 lost, 1 blank, Home, 7# 9 ft Intermediate); `upload-diary-trail` 200, `compute-session-summary` 200; session inactive, 12 minutes |
| Finished session page | Timeline, Fish and Stats tabs render; 13 events |
| Edit catch 1 (2.25 → 3 lb) | "Catch updated"; shown as 3 lb; the edit also placed the catch on the track |
| Add a catch afterwards (Tiger, 1.5 lb) | "Catch added"; shown in timeline |
| Delete that catch → UNDO | Restored |
| Delete that catch → wait | Gone from the database (13 events again) |
| Delete session → UNDO | Returned to the session; row still present |
| Diary list | Session listed; totals moved from 48 sessions · 37 fish to 49 · 39 |
| Scheduled stale-session job at 22:00 | Ran and left this active session alone |

Browser errors across the passing steps: **0** page errors, console errors or failed requests.

### Prompt 265 checks that this run covers

- **Verify 2 (both halves of a trail reach the server): passed.** Points recorded before and after a dozen reopenings were all in the final upload: 16 rows in `session_trails`, 16 distinct sort orders, 21:56:12 to 22:06:38.
- **Verify 4 (reload mid-session keeps the trail): passed**, with one caveat: the "reload" was a new browser page given the stored trail, not an in-place refresh.
- After the final upload the stored copy `trail:v1:<session id>` was gone from the browser.
- **Verify 3 (end the session offline, then send the leftover): not run.** It needs a second session, and every Home session lands in real venue figures (F2).
- The very first point (taken on the start screen at 21:55) is missing from the server. That is my test harness, which only began carrying the stored trail over from the second step; it is not evidence about the app.

## 3. Findings

### F1 (high) — flies chosen in the rig builder are not recognised by the live session

The rig builder saves each fly as `{ "name": …, "size": … }` (`DiaryNew.tsx`, the `flies_on_cast` it writes at line 294). Everything that reads it expects `{ "pattern": …, "size": … }` (`normaliseFliesOnCast` in `diaryService.ts`; `CatchFlow.tsx` lines 126 and 384).

What the angler sees:

- The main session screen shows no flies under the rod until a catch has been logged.
- The catch form says "No fly set — tap to assign" for every position, and Save stays disabled until the fly is picked again.
- Each re-pick writes a **change** event the angler never made, reason "catch correction". This session has two. They inflate "Changes" (9 shown, 7 real) and "End session · N logged", and put "Unknown" technique entries into the stored summary.

The owner's own rows show both shapes back to May, `name` where a session never had a catch on that position and `pattern` where one was "corrected".

Suggested fix: write `pattern` in `DiaryNew.tsx`, and make the two readers accept `name` as well so existing rows work. Small change; needs a test.

### F2 (high, owner's decision) — "Home (practice / no real venue)" sessions count towards the home venue

`compute-session-summary` (line 614, "Tier 3") maps a session called Home to the user's `home_venue_id`. For the owner that is Grafham Water. So this test session is now in real figures:

- `session_summaries`: venue `AW-GRAFHAM`, 2 fish, 0.20 h, **10.00 fish per hour**, not private.
- `angler_venue_stats` for the owner at Grafham: 33 sessions, 25 fish, last session date 2026-12-07.
- `venue_stats` for Grafham was rewritten at 22:06:43.
- 13 Home sessions in total sit in `session_summaries`.

Either the label is wrong or the mapping is. If practice sessions should not count, the summary step should skip sessions named Home.

### F3 (medium) — the stored summary credits both catches to one fly

`session_summaries.weather_periods[0].flies` has Brass Black Diawl Bach 2 catches, Brass Black Buzzer 0. The events, and the page's own Stats tab, say one each (catch 2 was on the Buzzer, `rig_position: top`). The summary also holds an "Unknown" technique with 1 catch and 4 minutes on an "Unknown" fly; both look like consequences of F1's extra change events, but that link is not proven.

### F4 (medium) — events and rods disagree on the rod number

The rod row is `rod_index 0`; all 13 events have `rod_index 1`, which is the column's default (the live flows do not send it). The "Switch rod" sheet counts events by rod number, so it shows **0c 0l 0b** for a rod with 2 catches, 1 lost and 1 blank. The same sheet shows the line as Floating after the change to Intermediate: it reads `line_name`, and a line change updates only `line_profile`.

### F5 (medium) — a second rod cannot be set up

Change → "Set up a new rod" opens the Switch rod sheet. "+ Set up a new rod" there returns to the Change screen with the message "Pick a field to update for the new rod". No rod is created. The two screens point at each other.

### F6 (medium) — the spot cannot be changed where no spots are loaded

Change → Spot shows a search box "No spots loaded for Home". Typing a name gives "No options found" and Save stays disabled. Only 6 venues have rows in `venue_spots`, so this affects most venues, not just Home.

### F7 (medium) — catches are not placed on the track when they are logged

After ending, the page said "GPS track: 16 points · 0/2 catches located". Both catches fall inside the track's time range. Editing catch 1 placed it (1/2). So a catch is only located if it is later edited.

### F8 (medium) — the first event after opening the app has no weather

Both catches were the first thing logged after a page load and have no temperature, wind or pressure. The lost fish and the blank, logged seconds later in the same page, have 6.5 °C, 1 mph SSW, 1038. The first weather reading for the session was taken at 21:58:47, after the first catch, although the session began at 21:55. The session screen does not fetch weather when it opens.

### F9 (low) — the catch editor uses different words from the live form

| Field | Live catch form | Editor |
|---|---|---|
| Species | Rainbow, Brown Trout, Brook Trout, Tiger Trout, Blue Trout, Other | Rainbow, Brown, Brook, Tiger, Blue, Grayling, Other |
| Depth | Upper, Upper to mid, Mid, … | surface, sub-surface, mid, deep |
| Position | point, top, middle | point, middle, top dropper, bob |

Catch 1 was logged at depth "Upper"; the editor showed no depth selected. Retrieve cannot be edited at all.

### F10 (low) — weight accepts decimals only

"2lb 4oz" is refused with "Enter a weight between 0 and 50 lb", which does not say what is wrong. "2.25" works.

### F11 (low, needs a hand check) — leader dial

I tapped 12 ft and 8 lb; "fluoro 15ft @ 8lb" was saved, and the screenshot before saving showed 15' and 6 lb highlighted with the centre marker on 12' and 6 lb. An automated tap landing mid-scroll could cause this, so treat it as unconfirmed. Separately, a leader change is stored only as text on the event; the rod row's leader fields stay empty and the session row keeps the starting leader and line.

### F12 (low) — deletes depend on the app staying open

Deleting a catch or a session waits 6 or 8 seconds in the browser before it happens. Closing the app in that time means nothing is deleted, after a message saying it was. The delete-session dialog also says "Cannot be undone" and is then followed by an UNDO button.

### F13 (low) — the weather log grows by one entry per event

11 entries in 12 minutes, several identical within the same minute.

### Cosmetic

- Returning to the main session screen keeps the previous scroll position, hiding the venue line.
- "1 blanks" on the session screen, the end screen and the diary list.
- The button "Change a fly — position · pattern" opens a chooser of eight things to change.
- Lost-fish positions are shown as raw "top" / "point".
- An empty "Pick a fly" sheet flashes after a fly is chosen.
- The end screen says "Voice hotwords will stop"; I found no voice control in this session.
- After ending, the page goes straight to the finished-session view; the end summary screen and "Session complete!" never appeared.
- The live session screen has two nested main landmarks.

## 4. Not run

- Logging while offline, the queued-saves banner, and ending a session offline (265 Verify 3).
- A real venue: weather for the venue, loaded spots, the venue email prompt at the end, `on-session-logged`.
- A river session, a second rod, an actual venue switch, saving and re-using a rig, "Other" species, notable fish, sharing a session.
- Anything over minutes rather than hours: the 10-minute weather repoll, screen wake lock, the 12-hour auto-end.
- A real phone and real GPS. The published site.

## 5. Test data left behind

All created by this run and identifiable by the session id above:

- 1 diary session "Home", 7 Dec 2026, with 13 events (notes begin "LOVABLE TEST"), 1 rod row, 16 track points.
- 1 summary row and the Grafham figures in F2.
- 1 saved ghillie question (`8ce1afa1-c65c-4e64-b6af-8984f3aeba6a`) and 1 unit of today's ghillie quota.
- Catch 1 now reads 3 lb (edited from 2 lb 4 oz as part of the test).

Removing the session needs a recompute of the owner's Grafham figures afterwards. Not done; waiting on the owner.

## 6. Suggested order

1. F1 (one small fix removes the fake change events and the "no fly set" screen).
2. Decide F2, then delete this test session and recompute.
3. F4 and F7 together (both are about what each event carries when it is saved), then F8.
4. F5 and F6 (two dead ends in the Change screen).
5. F3 once F1 is in, to see whether the wrong attribution remains.
6. F9–F13 and the cosmetic list.

## 7. Update 2026-12-07 22:59 UTC — session deleted, then recreated

The test session was deleted at 22:46 UTC at the owner's request (see `267_response.md`).
The owner then asked for the two deleted test sessions back. The original rows could not be restored
(no copy survived), so both were **recreated from the test notes** on 2026-12-07 22:57 UTC, with their
original session ids. This is an approximation:

- **Kept from the notes:** venue, date, start and end times, the rod set-up, every event's type, order,
  fly, species, weight or length, notes and change values, the ghillie question and its answer
  (same `query_id` `8ce1afa1…`), the track's first and last times and point counts (16 and 4).
- **Approximate or new:** event ids (all new, so `_bak_267_rod_index` no longer matches them), the
  seconds of most event times, the track points between the known ones, the weather log (4 entries
  instead of 11 on Home, none on Grafham), weather text ("conditions") and the answer's fourth chip
  category (`spot` is a guess). Rows are in their post-267 form (`rod_index 0`, "Rainbow Trout").
- **Figures rebuilt:** `compute-session-summary` for both, then `compute-angler-stats` and
  `compute-venue-stats` at `AW-GRAFHAM`: 34 sessions, 25 fish, last session 2026-12-07. The diary
  list shows 50 sessions · 40 fish. Both session pages open with their timelines (checked signed in).
- **Seen while rebuilding:** the Grafham check session's summary has `total_fish 0`, `blanked true`,
  although the session has one catch (22:32:10). Its only weather period runs 22:31–22:32 (1 minute)
  and the catch is not allocated to it. Whether the original summary had the same fault is not known.

The rebuilt Home summary reproduces F2 and F3 as first reported (2 fish, 0.20 h, 10.00 fish per hour;
both catches credited to the Diawl Bach; an "Unknown" technique with 1 catch).
