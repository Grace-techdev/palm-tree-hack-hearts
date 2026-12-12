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

1. Open http://localhost:5192 on the laptop: the phone shows in a frame. Choose **Ghost Gum Lagoon** (the choice is remembered; "Change" goes back), then "Yes, call me" on the one-time "Stay in the loop" step.
2. **This month** (November 2025) reads like a weather forecast: a full-width ochre hero "Strep A: High" (more than usual for this community at this time of year) with "Shared by Ghost Gum Lagoon Health Centre on 2 December 2025". Under it, "Your community, month by month": the last 12 months as pills with a level dot (four highs in a row), and the same months a year earlier, faint. High / Normal / Low are the same levels as more than / about / less than usual.
3. Press the left arrow (or the round button) to step back through earlier months and watch the level change. Right arrow returns to the latest update.
4. Tap the teal "Come in today" card: **Look out for** shows skin sores and sore throat, then "come to Ghost Gum Lagoon Health Centre. The test takes about an hour and treatment can start the same day."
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

## Family alert call (`alerts/`)

Parents sign up once and then get calls automatically. After choosing a community, a short "Stay in the loop" step asks for a mobile number (a fixed demo number, `0400 000 000`, never a real one) and consent ("Call me if something serious is happening in <community>"), with "Yes, call me" and "Not now". From then on the app listens in the background for its community, and "This month" shows a quiet line: "Calls on · 0400 000 000 · Change" (Change reopens the step, where calls can be turned off). When a clinic person sends an alert, the phone shows a simulated incoming call from the clinic with a short spoken message. The call itself lives in `alerts/` (see `alerts/README.md`); this app only owns the sign-up.

In the demo the call rings the app; in production the same trigger dials the parent's phone through a telephony provider, so the app does not need to be open.

Demo shortcut: `?demo` or a community link such as `#C050` lands already signed up, so during the pitch the parent does nothing and the phone just rings when the clinic presses the button. Browsers only allow the ringtone and vibration after one tap on the page, so tap the app once after opening it; the call screen appears either way.

Demo run, one address for everything:

```bash
node alerts/server/relay.mjs
```

- Parents app on the phone (same wifi): `http://<laptop-ip>:5199/community/#C050`. It opens signed up: "Calls on · 0400 000 000", with "Connected to the clinic." under it. Tap the page once so the ringtone can play.
- Clinic trigger on the laptop: `http://localhost:5199/alerts/demo/trigger.html`, choose Ghost Gum Lagoon and press "Call families".
- The phone rings; Accept reads the message aloud, End call returns to the app.

The app on port 5192 works too while the relay is running: the module is loaded from `community/alerts-client/` and finds the relay on port 5199 on the same host. With no relay, a trigger only reaches tabs of the same origin, and the rest of the app runs as before.

How it is wired (no changes needed in `alerts/`):

- `index.html` imports `./alerts-client/autowire.js` after `app.js`, with the relay on port 5199 as the fallback. `community/alerts-client/` is a plain copy of `alerts/client/family-alerts.js` and `autowire.js` (this app is served with `community/` as the web root); copy the two files again if `alerts/client/` changes.
- Choice: `localStorage["palm-tree-alert-optin"]` holds the community id (for example `C050`) when calls are on, and is removed when off or when the family changes community. `palm-tree-alert-phone` holds the demo number and `palm-tree-alert-asked` records that the sign-up step was answered.
- Event: `window` gets a `palm-tree:alert-optin` event on load and on every change, with `detail = { optedIn, communityId, communityName, clinic }`.
- API: `window.PalmTreeCommunity.current()` returns the same object, `.setOptIn(true|false)` changes it, `.mount()` returns `#alert-mount`, an empty layer covering the whole phone (above the tabs) where the incoming call is shown. The layer ignores clicks until something is put in it.
- The module reports `palm-tree:alert-status` (`relay`, `tab-only`, `reconnecting`), shown as a short line under "Calls on".
