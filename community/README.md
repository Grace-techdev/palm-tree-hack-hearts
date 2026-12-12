# Our Community (App 2: families)

A phone-first page for parents and families: in plain words, is Strep A (skin sores and sore throats) more common than usual in their own community right now, what to look out for, and that their clinic can test in about an hour, so they bring children in early.

Part of the Palm Tree platform: App 1 (`clinics/`, port 5191) is for clinic managers and staff; this app is what the clinic shares with families. Both use the shared Strep A Connect tokens (warm off-white, teal, terracotta, ochre / green / blue-grey status colours), so they read as one platform.

## Run

```bash
python3 community/build_data.py
```

```bash
python3 -m http.server 5192 --directory community
```

Open http://localhost:5192. No install and no network needed (plain HTML, CSS and JS; `data.js` is committed, so the first command is only needed when the data changes). In Claude Code, the `community` entry in the workspace `.claude/launch.json` (not in the repo, `.claude` is ignored) starts the same server.

## 60-second demo path

1. Open http://localhost:5192 on the laptop: the phone shows in a frame. Choose **Ghost Gum Lagoon** (the choice is remembered; "Change" goes back).
2. **This month** (November 2025): "More than usual" for this community at this time of year, "Shared by Ghost Gum Lagoon Health Centre on 2 December 2025". Point at the 12-month strip (four months in a row) and the time-of-year card.
3. Press the left arrow (or the round button) to step back through earlier months and watch the level change. Right arrow returns to the latest update.
4. Tap the dark "Come in and get checked" button: **Look out for** shows skin sores and sore throat, then "come to Ghost Gum Lagoon Health Centre. The test takes about an hour and treatment can start the same day."
5. **Clinic** tab: on-the-spot testing since 1 May 2024, who shares the updates, and what the app does not do.
6. **Read aloud** speaks the screen; **Share with family** opens the share sheet (or copies the message).

Other good examples: `#C001` Boab Hill (about usual), `#C055` Sandy Valley (small community, counts shown as "a few"), `#C003` Bloodwood Valley (lab only, no on-the-spot testing yet). Adding `#C050` style community ids to the URL jumps straight in.

## How the level is worked out

`build_data.py` reads `data/clean/gas_visits.csv` (rows with `exclude_from_counts = Yes` left out) and, for each community and month, adds up program visits for that month and the two before it. That is compared with the same three months in the other years, for the same community only. At least 30% above and at least 3 visits more is "more than usual"; at least 30% below and at least 3 fewer is "less than usual"; everything else is "about usual". The time-of-year card uses all clinics together.

## Rules it keeps

- No diagnosis: it only ever says "come in and get checked".
- No patient-level data: the browser only receives a level and a worded count per community and month.
- Counts under 5 are never shown ("a few"); larger counts are rounded to the nearest 5.
- A community is compared only with its own usual, never with other communities.
- "Less than usual" is worded carefully: fewer visits can mean less sickness or that it was hard to get to the clinic.
- Each update carries "Shared by <clinic> on <date>": the clinic decides what goes out. In this demo the date is the first weekday of the following month.
- December 2025 is a half month in the data, so the latest update is November 2025.
- "Synthetic data" is marked on every screen. No faces and no cultural artwork.

## Hook for the family alert call module (`alerts/`)

The "This month" screen has an opt-in switch: "Get a call if something serious happens in my community". This app only stores the choice; the alert module does the rest.

- Choice: `localStorage["palm-tree-alert-optin"]` holds the community id (for example `C050`) when on, and is removed when off or when the family changes community.
- Event: `window` gets a `palm-tree:alert-optin` event on load and on every change, with `detail = { optedIn, communityId, communityName, clinic }`.
- API: `window.PalmTreeCommunity.current()` returns the same object, `.setOptIn(true|false)` changes it, `.mount()` returns `#alert-mount`, an empty layer covering the whole phone (above the tabs) for the incoming-call screen. The layer ignores clicks until something is put in it.
