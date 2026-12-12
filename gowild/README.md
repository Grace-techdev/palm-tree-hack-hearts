# Hours, Not Days

**One line:** a one-page Strep A testing dashboard for a remote clinic manager or an ACCHO health team, built around one idea: the test now takes minutes, so the time that is left is in the step from a positive result to treatment.

> **Synthetic data.** Every record is from the Hack for Hearts synthetic dataset (Interfuze, CC BY-NC 4.0). No real people, clinics or communities. The page says so on every screen.

It works as one product with **Double Check** (`doublecheck/` on branch `grace/double-check`), which turns the month into **signal → double check → act**: it gives the manager this month's actions (for example a treatment gap, testing gone quiet against the clinic's own usual, analyser trouble), each verified as real rather than a data artefact, while the data fixes (resent HL7, duplicates, UTC dates, invalid runs) happen automatically. The monthly order for the clinic manager or ACCHO data lead is: **review this month's actions in Double Check → read this dashboard → approve the read-out → share.**

![Hero: the clock](docs/screenshot-hero.png)

## Run it

No internet, no API key and no libraries are needed. The built data file (`site/data.js`) is committed.

```bash
# from the repo root
python3 -m http.server 8796 --directory gowild/site
```

Then open http://localhost:8796. Use a local server rather than opening the file directly, so the browser loads the data file.

To rebuild the data after `src/clean_data.py` has run (needs pandas):

```bash
python3 gowild/build_data.py
```

## What it shows

1. **The clock.** Two lanes race from swab to result: lab culture (median 84 hours) and the clinic analyser (median 0.7 hours, 42 minutes). Then a second bar shows what happened after a positive analyser result: 71% treated the same day, 29% one or two days later. Time to result and time to treatment are shown as two separate steps on purpose.
2. **Switching on.** A map of the (invented) communities. Press play and each community lights up in the month its analyser arrived (`poct_start_date`), from July 2023 to January 2025. The map carries no scores. Click a community to open its story.
3. **Your clinic, against its own history.** Pick the whole program, a region or a community.
   - Four numbers for the read-out period (Sep–Nov 2025, or Dec 2024–Nov 2025), each set against the same months a year earlier: tests (analyser and lab), share positive, time to result, positives treated the same day.
   - Tests and share positive over time, by month or quarter, with the analyser's arrival marked, the July–September dip shaded and December 2025 marked partial.
   - When treatment was given after a positive result (same day, 1–2 days, 3+ days), over time.
   - Before and after the analyser, each community against its own months before it arrived (pooled for the program and regions, never compared with each other).
4. **Plain-English read-out with an approval step.** The approval is locked until this month's signals for this community and period have been reviewed in Double Check ("This month's signals not yet reviewed", with a **Review this month's actions** button). A template writes a short read-out for the community health meeting. It starts as a **Draft**. Every number in it is read from the data file, and ticking "Show where each number comes from" shows the field it came from. A named clinic manager (or ACCHO health team lead) ticks that they have read it against the charts and approves it. Only then do Print and Copy unlock. Approval is tied to this community, this period and this data extract, and is kept only on this device.

Each headline number has a small two-half **checked badge**. Click it to see what the number went through, with real counts for the selected community and period (resent HL7 messages merged, same-day duplicate visits removed, repeat results used, tests with no valid result left out, analyser vs lab culture agreement, UTC vs clinic local date). The left half is the automatic data fixes; the right half turns the same colour once a person has reviewed this month's actions in Double Check.

**Demo keys:** `T` marks this month's actions as reviewed (or undoes it), so the demo never depends on Double Check running. `1` to `4` jump to the four sections, `P` plays the rollout, `R` replays the clock. `?scope=C001` opens a community straight away; `?still=1` turns the motion off.

| The rollout map | A community against its own history |
|---|---|
| ![Rollout map](docs/screenshot-map.png) | ![Community view](docs/screenshot-story.png) |

![Read-out with the approval step](docs/screenshot-readout.png)

## Linking with Double Check (URL contract)

**Out, to Double Check.** "Review this month's actions" opens:

```
http://localhost:5187/?scope=<scope>&period=<from>_<to>&return=<this page's address>
```

- `scope`: `ALL` (whole program), a region id (`R01`) or a community id (`C001`).
- `period`: first and last month of the read-out period, `YYYY-MM_YYYY-MM`. Today that is `2025-09_2025-11` (Sep–Nov 2025) or `2024-12_2025-11` (Dec 2024–Nov 2025).
- `return`: where to send the user back, for example `http://localhost:8796/`.

**Back, from Double Check.** After a person has reviewed the actions, link to:

```
<return>?scope=<scope>&period=<from>_<to>&trust=confirmed&trustBy=<name>&trustDate=<YYYY-MM-DD>
```

for example `http://localhost:8796/?scope=C001&period=2025-09_2025-11&trust=confirmed&trustBy=Sam%20Lee&trustDate=2025-12-12`.

The dashboard then shows "Actions reviewed by <name> on <date>" for that scope and period and unlocks the approval. A single month (`period=2025-11`) is also accepted and applies to the read-out period that contains it. The name is trimmed to 60 characters of letters, digits and basic punctuation; the trust parameters are removed from the address bar once read. The review is stored on this device per scope and period, and undoing it also withdraws that read-out's approval.

## Shared look

Colour and type tokens are in `site/tokens.css` (CSS custom properties, loaded before `style.css`). Double Check copies the same values so the two apps read as one product. Point-of-care is always `--analyser` (teal), lab culture always `--lab` (amber), and `--checked` / `--unchecked` colour the two halves of the checked badge.

## Same numbers as Double Check and `docs/data-quality.md`

`build_data.py` asserts the shared figures on every build, so a change in the data fails loudly: 11,502 tests after removing 7 tests on same-day duplicate visits; 1,803 analyser tests also cultured, 1,746 (96.8%) agreeing; 278 failed first runs; 30 tests never valid; 39 resent HL7 messages; 716 runs whose UTC date differs from the clinic local date.

One difference we keep on purpose: **5,921 analyser tests here, 5,922 in Double Check.** One analyser test sits on a same-day duplicate visit. The dashboard leaves it out (rule 1: count visits once); Double Check counts every analyser result, because it is checking the machine's output, not counting visits. Months match: Double Check groups runs by clinic local analysis date and the dashboard by visit date, and every run falls on its visit date once converted to local time.

## What is real and what is computed

| On screen | Where it comes from |
|---|---|
| Tests, positives, time to result, days to treatment | Counted and computed by `build_data.py` from `data/clean/gas_visits.csv`, `gas_tests.csv` and `gas_treatment.csv` |
| Analyser start dates, community and region names, map positions | `data/communities.csv` and `data/regions.csv` (all invented by the dataset makers) |
| Australia outline | Hand-simplified backdrop in `site/australia.js`, not an accurate coastline |
| Read-out wording | A fixed template in `site/app.js`. No AI model is called. Numbers are slotted in from `site/data.js` |
| Approval name and time | Typed by the user in the browser and stored in `localStorage` only |
| "Actions reviewed by" name and date | From Double Check's return link (or the demo switch), stored in `localStorage` only |
| Check counts behind the badges | Counted by `build_data.py` per scope and period, from the cleaned tables and the raw HL7 file; under 5 shown as "<5" |

## Data rules applied

- Same-day duplicate visits (`exclude_from_counts = Yes`) are left out.
- A test's result is the repeat result if there was a repeat (`final_result`).
- The 30 tests with no valid analyser result even after a repeat are left out of the share positive.
- December 2025 ends on 15 December: shown as partial (hatched) and left out of the read-out and the positivity line.
- Time to result (`result_turnaround_hours`) and time to treatment (`days_to_treatment`, treated positives only) are separate measures. Lab-culture same-day treatment is often given before the result is back, so lab and analyser treatment times are not a like-for-like comparison; the page says so where they meet.
- Visits dip about 39% every July to September, so the read-out compares with the same months a year earlier, not the month before.
- **Small numbers are suppressed in `build_data.py`, before anything reaches the browser.** Counts from 1 to 4 become "<5". A share is only given when both its numerator and the rest of its denominator are 5 or more. When counts that add up to a shown total include one under 5, all of them are hidden (otherwise the total would give the small one away); for the treatment chart, 1–2 days and 3+ days are then merged into "1+ days". Communities open in quarters by default for the same reason.

## Ground rules we designed to

- Synthetic data only, said on screen.
- No patient-level views. Nothing diagnoses or triages anyone.
- No scores, rankings or league tables. A community is only compared with its own past; the map shows place and analyser status only.
- Indigenous Data Sovereignty and CARE: the read-out stays a draft until a named person in the community's own service approves it, and the page says the community decides who sees it.
- No faces, no dot-painting or "Aboriginal-style" art, no Aboriginal language words. Strengths-based wording: "what is working" before "where to look next".

## Files

| Path | What it is |
|---|---|
| `build_data.py` | Reads `data/clean/`, applies the rules above, writes `site/data.js` |
| `site/tokens.css` | Colour and type tokens shared with Double Check |
| `site/index.html`, `site/style.css`, `site/app.js` | The page: plain HTML, CSS and JavaScript, system fonts, hand-drawn SVG charts |
| `site/australia.js` | Simplified outline used behind the map |
| `site/data.js` | Generated aggregates (committed so the page runs straight away) |
| `docs/` | Screenshots |
