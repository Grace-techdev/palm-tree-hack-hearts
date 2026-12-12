# Strep A Pulse

**One line:** a one-page view of Strep A testing, results and time to treatment for each community, with a plain-English read-out that a clinic manager checks and approves before it is shared.

> Every record here is synthetic. No real people, clinics or communities.

## Run it

From the repo root (the pipelines read the shared `data/` folder at the top of the repo):

```
cd namashworks
python pipeline/build_metrics.py      # ../data/*.csv  ->  docs/data/metrics.js
python pipeline/build_silver.py       # ../data/*.csv + HL7  ->  docs/data/silver.js
python pipeline/build_gold.py         # ../data HL7  ->  docs/data/feed.js (live replay)
python pipeline/build_forecast.py     # ../data/*.csv  ->  docs/data/forecast.js (Plan ahead)
python -m http.server 8765 --directory docs
```

Then open http://localhost:8765. You can also open `namashworks/docs/index.html` straight from disk: it needs no server, no internet and no libraries. The built `docs/data/*.js` files are committed, so the page works without running the pipelines. Needs `pandas` and `scipy`.

## Who it is for, and what they do with it

A **clinic manager** (or the health team at an Aboriginal Community Controlled Health Organisation) picks their community or region and a period, and sees:

- how many Strep A tests were done, split by point-of-care analyser and lab culture
- the share positive
- how quickly positive results were treated (average days, and the share treated the same day)
- a read-out in plain English, including **things to check**, such as positive tests with no treatment recorded

## Where a person says yes

The read-out starts as a **Draft**. A clinic manager reads it against the charts and approves it by name. Only an approved read-out should leave the clinic. Approval is per community, per period and per data extract: new data means a new draft.

## How we used the data

**Trusted:**
- The visit, test and treatment tables. They join 1-to-1 (every test has one treatment row and one outcome row).
- The analyser results. Every PoCT test matches its analyser runs exactly.

**Rules we applied:**
- A test's result is the repeat result if there was a repeat, otherwise the first result.
- 30 tests never gave a valid analyser result. For those, we used the lab culture result.
- Months use the clinic's local visit date (HL7 times are UTC; we do not use them here).

**Thrown out or hidden:**
- Rates for any month with fewer than 5 tests (or 5 treated positives). A few tests can swing a rate wildly.
- December 2025 is flagged as a part month (data ends 15 Dec).

**What we would not claim:**
- We do not rank or score communities. Each area is compared only with its own past.
- Faster treatment after the analyser arrived is shown as a fact about these records, not as proof of what caused it.
- Nothing here is about an individual patient, and nothing diagnoses or triages anyone.

## Silver: did it make a difference, and can we trust the data?

Two more tabs, built by `python pipeline/build_silver.py` (writes `docs/data/silver.js`).

**Did the analyser help?** The analyser arrived one community at a time, so each community is compared with its own months before. Communities still on lab testing over the same months act as the comparison group.

| Finding | Number |
|---|---|
| Days from positive test to treatment | 3.23 → 0.45 (2.8 days faster, 95% CI 2.7 to 2.9) |
| Positives treated the same day | 35% → 71% |
| Positives with any treatment recorded | 87% → 93% |
| Comparison communities, same months | 3.34 → 3.14 days (barely changed) |
| ARF, 12 months before vs after (35 communities) | 391 → 417 episodes. Against the comparison group, the rate ratio is 1.01 (95% CI 0.72 to 1.42). **No clear change, and we do not claim one.** |

**Modelled programs** (3 years before vs after, against remote regions without a program of the same aim):
- Outreach injection nurses: about +10 percentage points of injections given (7 to 13). A clear improvement.
- Clinic recall upgrade: about +9 points (3 to 16). A clear improvement.
- Skin sore screening, housing upgrade, community prevention: no clear change in ARF.
- The 2015 WA "Reporting change": ARF jumps 71%. That is notification starting, not disease.

**Can we trust the data?**
- We parsed the raw HL7 feed ourselves. 6,200 of 6,200 results match the CSV (result, Ct value, device).
- **39 messages were sent twice** (exact copies). We count each result once.
- The analyser agrees with lab culture on the same swab: 97.8% of positives found, 96.1% of negatives (1,803 swabs).
- UTC vs local time: 716 results (12%) change date. We group by clinic local time.
- **Communities going quiet:** visits are compared with the same months in other years, so seasonal dips are not flagged. Now: Brolga Well and Wallaby Valley. Past spells include Billabong Point (9 visits against about 52 usual, Sep 2024 to Feb 2025).
- **Silent analysers:** Bluebush Ridge's analyser was out of service from Mar to May 2025, and its swabs went back to the lab. Billabong Point had no visits at all for 123 days, so check that its data is still arriving.
- **Analyser failure rates** sit on a funnel plot with chance limits. No clinic is outside them, and no tube lot or software version stands out once you allow for chance.
- **Register traps:** WA notification started in 2015; five registers only start in 2013 to 2016.

**What we would not claim:**
- That the analyser reduced ARF.
- That any community is better or worse than another (nothing is ranked).
- That a quiet spell means fewer infections: it may mean fewer visits, or data not arriving.

## Gold: from data to a trusted update the community can keep

`python pipeline/build_gold.py` writes `docs/data/feed.js`.

### Write-up tab: AI writes the words, the page checks the numbers, a person says yes

1. **The facts.** For the chosen area and period, the page lists every figure computed from the data.
2. **Draft the words.**
   - "Copy prompt for Claude" builds a prompt that holds **only those aggregate facts** and rules: no other numbers, no ranking, no claims about cause or rheumatic fever, nothing about individuals. The clinic pastes it into its own approved AI tool, so no person-level data ever goes in.
   - "Use our plain-English draft" gives a starting draft with no AI at all.
3. **Every number checked.** Each number in the pasted draft is matched against the facts:
   - **green:** matches a fact
   - **red:** not in the data, so a likely AI mistake
   - **yellow:** wording to review: ranking words ("best", "worst"), claims about cause ("because of", "led to"), mentions of rheumatic fever, anything that looks like a person or sample ID, or clinical advice
   - dates are ignored
4. **A person says yes.**
   - Approval is **blocked** while any number is red.
   - Yellow wording must be ticked as reviewed first.
   - Approval records who approved and when.
   - Only an approved write-up can be printed, as a one-page update for the community, stating that "This data belongs to the community."

### Live feed tab: the analyser feed as an early warning

Replays the **raw HL7 messages** from 1 Aug to 15 Dec 2025 (1,194 messages) as if they were arriving now. The browser:
- parses each HL7 message itself
- **catches resent duplicates** by message ID (9 in this window)
- shows times in **clinic local time**
- warns when a result arrives more than 30 minutes late, or a run fails twice in a row
- raises a **silent-analyser alert** after at least 3 weeks with no results, when a gap that long would happen less than 1 time in 1,000 at that analyser's usual pace (learned only from the 6 months *before* the replay), and clears it when results resume. A looser 1-in-100 rule raised 20 alerts in 4.5 months, mostly holiday quiet, which would teach staff to ignore them.

Saltwater Island's long silence from September 2025 shows up as it happens.

## Plan ahead and How it fits: forecasts for services, and the system design

`python pipeline/build_forecast.py` writes `docs/data/forecast.js`. The full design is in [DESIGN.md](DESIGN.md).

**Plan ahead:**
- Forecasts tests and positives for Jan to Mar 2026, by region, and analyser tests by clinic. These are aggregates only: no person is scored, and no Medicare or other identifier is used.
- Method: the same months in the last two years, adjusted for the trend, then corrected by last year's median miss. The 80% range comes from a backtest on 2025.
- Accuracy: across all communities, monthly tests were within about ±10%; single regions ±15% to ±39%. The page shows each region's own figure.

Each forecast feeds a written-out rule that produces a **suggestion** for a named person to approve or decline:
- extra outreach where a seasonal peak in positives is likely, and only where last year's forecasts were within ±40%
- analyser tube orders per clinic
- a call to clinics that have gone quiet
- extending programs with clear evidence (outreach injection nurses, the clinic recall upgrade)

**How it fits** is the HLD:
- the clinic (identity, Medicare and IHI stay here)
- the community governance gateway (aggregation, suppression, identifiers stripped)
- Strep A Pulse (aggregates only)
- the people who decide

A table shows what crosses each boundary and what never does. It also explains why predictions are not linked to Medicare cards: the ground rules, the Privacy Act and Healthcare Identifiers Act, and Indigenous Data Sovereignty.

## Two-minute demo

1. **Overview** (20 s): pick Boab Hill, then All. "A clinic manager sees tests, positivity and days to treatment. The read-out is a draft until they approve it."
2. **Did the analyser help?** (30 s): "Treatment went from 3.2 days to under half a day, while lab-only communities stayed flat. Rheumatic fever: we do not claim a change, and here is why."
3. **Can we trust the data?** (25 s): "We parsed the raw analyser feed. It had 39 resent duplicates. Bluebush Ridge's analyser was down from March to May. Billabong Point went quiet. No clinic is singled out by chance."
4. **Write-up** (30 s): paste an AI draft. "This 75% isn't in the data, so it's red and approval is blocked. 'Because of' gets flagged. Fix it, approve it, print it for the community."
5. **Live feed** (15 s): press Play. "Duplicates caught, silent analysers flagged as it happens."
6. *(If asked about prediction or Medicare)* **Plan ahead** and **How it fits**: "We predict for services, not people. Medicare and IHI stay inside the clinic. Only counts cross, and only with the community's say."

## Checks

`build_metrics.py` asserts that the community totals add up to the overall totals, and that every visit and test is counted. Headline figures were recomputed directly from the CSVs and match the page. For example, 2025 across all program communities: 3,732 tests, 44% positive, 0.7 days to treatment, 68% treated the same day.

Data: Hack for Hearts synthetic dataset, Interfuze (CC BY-NC 4.0).
