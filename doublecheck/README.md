# Double Check

**What needs me this month?** A clinic manager or ACCHO data lead opens Double Check, sees the few things that look different from their own usual, sees each one checked twice so a trick of the data is not mistaken for a real change, and decides what to do. Signal, double check, act. A named person approves the month's actions before anything is shared.

Built for Hack for Hearts on the cleaned Hack for Hearts synthetic dataset, Interfuze (CC BY-NC 4.0). Synthetic data only: no real people, clinics or communities.

It is the companion to the dashboard "Hours, Not Days" (`gowild/` on branch `grace/gowild-bronze`): same colours and type, the same counting rules, and links in both directions.

## The idea in three steps

1. **Signal.** Each month the build looks for things that may need a person. Every signal is judged only against that clinic's or that analyser's own history. Nothing is compared between clinics or communities, nothing is ranked or scored, and no count under 5 is shown.
   - Treatment is waiting a day or more: analyser positives treated one or two days after the visit, though the result was back within about 1.5 hours.
   - Testing went quiet: a clinic's visits fall well below its own usual.
   - More failed runs than this analyser's usual: Invalid, Indeterminate or Aborted first runs.
   - The analyser was not available: "PoCT not available" recorded after the clinic's start date.
2. **Double check.** Every signal gets two checks that ask whether it is real or an artefact. The capsule's two halves are the two checks. For a quiet month: is it the season (same month last year), and did the feed stop or did the visits stop? For a treatment gap: was the result slow, and is it a date artefact? A signal that a check explains away (a clinic's own seasonal dip) is set aside with a "checked" mark and never becomes a task.
3. **Act.** Each signal that survives becomes a suggested action in plain words, such as "Ask the clinic whether same-day treatment is getting stuck", "Call the clinic", "Book an analyser check" or "No action needed, mention it in the report". The person chooses Act or Not needed, and can add a note. When every signal has a decision, "This month's actions" unlocks. Only a named person can approve it for sharing.

Data-level fixes are made automatically and shown only as small "checked" marks: 39 resent HL7 messages merged, 716 runs moved from the UTC day to the clinic's local day, same-day duplicate visits left out, tests with no valid result after a repeat left out of positivity, and analyser against lab culture agreement (agreement, not accuracy: lab culture is not perfect either).

## Run it

Needs Node 20 or later. Everything is local: no network is needed once `npm install` has run, and fonts are system fonts.

```bash
cd doublecheck
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5187 on the laptop. A wide screen gets the big screen with a phone view docked on the left. A phone gets the phone view: scan the QR code (same wifi), and its taps move the big screen.

To rebuild the numbers from the data (needs Python with pandas), from the repo root:

```bash
python3 doublecheck/build_data.py
```

### URL options

- `?skip` opens on the full wall without the opening and replay.
- `?still` is the same with no motion at all, for a screenshot or a slow projector.
- `?fresh` clears every decision and approval, on every device in the room.
- `?name=Grace` fills in the name used for decisions and approval.
- `?phone` forces the phone view on a wide screen. `?room=stage` joins a device to the big screen (the QR code already has it).
- From the dashboard: `?scope=<community or region id>&period=<start>_<end>&return=<dashboard url>` opens the last month of that period, limited to that community or region. After approval the button "See this month's dashboard" goes back with `trust=confirmed&trustBy=<name>&trustDate=<YYYY-MM-DD>`.

### Keys on the big screen

`Space` replay or pause · `←` `→` month · `D` April 2025 (the demo month) · `Z` open or close the month's signals · `C` decide the next signal with its suggested choice · `0` signals, `1` `2` `3` the automatic checks on the wall · `E` jump to the end of the replay · `P` hide the docked phone · `R` reset and replay.

## Demo path (two minutes)

1. Load the page. Ten-second opening: "A clinic goes quiet. Treatment waits a day. An analyser keeps failing. What needs me this month?"
2. The program replays month by month, July 2023 to December 2025 (December is a part month). One capsule is one test. Glowing capsules above a month are its signals. The headline counts them.
3. The replay ends by opening April 2025 (or press `D` at any time): "3 things need you this month". Three rows read left to right: signal, double check, act. Treatment is waiting at one clinic (the result was back in under an hour, so the wait is in the treatment step). One analyser has more failed runs than its own usual. One analyser was down, and the tests went to the lab, so no action is needed.
4. On the phone (docked, or a real phone from the QR code): Act, Act, Not needed. The big screen follows each tap.
5. "This month's actions" unlocks. Type a name, approve. The month turns mint on the wall, and "See this month's dashboard" opens Hours, Not Days with the approval attached.
6. If there is time: `→` to a month with a quiet clinic, or `1` `2` `3` to show what was checked automatically (resent messages, analyser against lab, first run against repeat).

## What is real

- Every number comes from `data/` and `data/clean/` through `build_data.py`, which asserts the headline figures and fails if the data changes: 6,239 HL7 messages for 6,200 runs (39 resent, byte for byte), 5,922 analyser tests, 1,803 samples with a valid analyser result and a lab culture (96.8% agree; 40 analyser detected and lab not, 17 the other way), 278 first runs repeated (30 still with no valid result, all sent to the lab), 716 runs that shift a day in UTC, 673 of 2,337 treated analyser positives treated one or two days later.
- Monthly test counts and positivity use the dashboard's rules (duplicates left out, no-valid-result tests out of the positivity denominator) and match it exactly.
- The signal rules, written down in `build_data.py`:
  - Treatment gap: at least 6 treated analyser positives at the clinic that month, at least 5 treated a day or more later, and that share at least 1.6 times the clinic's share in its other months.
  - Quiet: visits at or under 40% of the clinic's own monthly median, where the median is at least 8 or the month before was also low. Set aside as seasonal when the same month a year earlier was also at or under half the median. The part month (December 2025) is never called quiet.
  - Analyser: at least 3 failed first runs, at least double the analyser's own rate over at least 6 earlier months.
  - PoCT gap: `poct_available = No` after the clinic's `poct_start_date` (one clinic, 21 March to 7 April 2025).
  - Over the 30 months this gives 48 signals that need a person and 7 set aside as seasonal.
- Only counts and signal texts reach the browser (`src/data/program.json`). No visit, test, participant, sample or operator identifiers. Capsules are drawn from monthly counts in a shuffled order.
- Phone and big screen sync live through a small relay in the dev server (`server/sync.ts`, Server-Sent Events). Decisions and approvals are also saved on the device.

## What is replayed or simplified

- The month-by-month replay is a replay of history, not a live feed. (The live HL7 feed is in Strep A Pulse, `namashworks/`.)
- Thresholds for the signals are our own first guesses, for a clinic to tune. The suggested actions are fixed sentences per signal type, not clinical advice.
- "Did the feed stop?" compares clinic visits with analyser messages. In this dataset the two always fall together, so no feed fault is ever found.
- The note is a fixed template. There is no AI call in this build.
- Every wide screen opened on the same room follows and drives the same month, so a second laptop on the default room moves the first one during its replay. Give a second big screen its own room, for example `?room=rehearsal`.
- The relay keeps state in memory with no sign-in, and "named person" is a typed name. `npm run build` gives a static site that works on one device without sync.
- The link back to the dashboard assumes it is served on http://localhost:8796 unless `return` says otherwise.

## Rules we kept

Synthetic data only, labelled on screen. No patient-level views, no diagnosing or triaging. No scoring, ranking or league tables of clinics or communities: each is compared with its own history only. No staff-level measures: operator logins are not used. Counts under 5 are never shown. The community owns its data: nothing is marked as shared until a named person approves it.

## Layout

- `build_data.py`: reads the cleaned data, checks every number, finds the signals, writes `src/data/program.json`.
- `src/signals.ts`: signals in scope, automatic marks and the note.
- `src/store.ts`: decisions, approvals, sync, dashboard links.
- `src/three/Wall.ts`: the capsule wall (three.js, instanced).
- `src/board/Board.tsx`: the big screen. `src/phone/Phone.tsx`: the phone view and the signal card.
- `server/sync.ts`: the relay, loaded as a Vite plugin.
