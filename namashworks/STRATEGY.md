# Hack for Hearts: what we found and how we win

All numbers below come from profiling the synthetic dataset in `data/` (Strep A program 2023-01 to 2025-12; ARF/RHD register 2010 to 2025).

## 1. The challenge in one paragraph

Strep A causes sore throats and skin sores. Repeated untreated infections lead to acute rheumatic fever (ARF), then to rheumatic heart disease (RHD). Point-of-care testing (PoCT, a cobas liat analyser in the clinic) gives a result in about 40 minutes instead of 3 to 4 days from the lab, so a child can be treated at the same visit. The task is to build something a health service (a clinic manager or an Aboriginal Community Controlled Health Organisation) can use to **see, trust and act on** that data.

- **Bronze:** one-page dashboard of tests, positivity and time to treatment over time, by community or region, plus a plain-English read-out.
- **Silver:** did PoCT make a difference (time to treatment, then ARF) compared with communities that did not have it yet? Flag communities going quiet and data that cannot be trusted.
- **Gold:** open.
- **Judging:** booth scores, then a 2-minute demo plus 1 minute of questions. Judges come from CSIRO, WA Data Science Innovation Hub, Heart Foundation, MLAI and Interfuze (who built the dataset, so they know every trap in it).
- **Hand-in, before 15:00:** name and one line; who it is for; **where a person says yes**; **what you trusted, threw out and would not claim**; public repo with steady commits; demo link.

## 2. How the data fits together

```
communities (59; 43 in program; 38 with a PoCT start date; 5 in program, lab only)
  └─ gas_participants (8,133) ─ gas_visits (12,567) ─ gas_tests (11,509: 5,922 PoCT, 5,587 lab)
                                     │                    └─ gas_poct_runs (6,200) ⇄ HL7 messages (same runs)
                                     ├─ gas_treatment (1 per test)    └─ gas_outcomes (1 per test)
                                     └─ arf_episodes.preceding_gas_visit_id (49 links)
patients (10,394 on register) ─ arf_episodes (7,702) / rhd_diagnoses / echos / surgery / prophylaxis_doses
regions (20) ─ population, monthly_counts, initiatives (6 "modelled programs")
```

PoCT rolled out **one community at a time** (Jul 2023 to Jan 2025): a stepped-wedge design. Each community's months before its start date are its own control. So are the 5 program communities that never got PoCT (C003, C011, C012, C013, C034).

## 3. What the data says (the headline findings)

| Finding | Number |
|---|---|
| PoCT cuts days to treatment for a positive | **3.2 days to 0.4 days** (same before PoCT and in never-PoCT communities, so it is not a time trend) |
| Positives treated the same day | **31% to 66%** |
| Positives treated at all | 87% to 93% |
| Result turnaround | lab median 84 h (48 to 120 h); PoCT 0.4 to 1.5 h |
| PoCT agreement with lab culture (1,803 paired) | sensitivity about 98% (751/768), specificity about 96% (995/1,035) |
| Positivity | 42-43% for both test types; impetigo about 48%, pharyngitis about 30% |
| ARF in PoCT communities, before vs after start | **No detectable fall** (about 1.8 per 1,000 per year before, 1.8 to 2.0 after). A small rise right after start could be extra cases being found. |

**The honest Silver story:** PoCT clearly moves the *process* (faster, more complete treatment). It is **too early and too rare** to claim a change in ARF: ARF lags infection by weeks to years, and two years of data is not enough. Saying this out loud will set you apart. Interfuze built the data, and a team that claims "PoCT cut ARF by X%" has fallen into the trap.

## 4. Traps and data you cannot trust (show these at the booth)

1. **The 2015 WA reporting change (I03, R06 to R10).** R06 ARF jumps from about 22 a year to 57 in 2015. That is notification starting, not an outbreak.
2. **Registers start late.** R16 and R17 start in 2013, R18 to R20 in 2015-16. Zeros before that are "no register", not "no ARF".
3. **UTC vs local time.** HL7 times are UTC. 716 of 6,200 runs (12%) fall on a different date in UTC than in local time. Group by local date.
4. **Analyser failure rates look different, but it's chance.** Raw rates vary (Sandy Beach about 13% of all runs). Counting first runs only and allowing for chance with a funnel plot, **no clinic is outside the limits**. Say so; don't single a clinic out. Also: **39 HL7 messages are resent duplicates** (exact copies), and Bluebush Ridge's analyser was out of service from Mar to May 2025 (swabs went to the lab).
5. **Silent analysers and quiet communities.** Saltwater Island's analyser sends nothing between 16 Sep and 5 Dec 2025. Comparing Jul-Dec 2025 with Jul-Dec 2024, visits fell at Mangrove Gorge (-47%), Barra Valley (-44%), Brolga Well (-39%, 0 visits in Nov 2025) and Saltwater Island (-38%). Visits are **seasonal** (dips around Jul and Oct), so compare a month with the same month last year, never with the month before.
6. **Messages arrive late.** 41% of messages are sent 5 to 30 minutes after the run. A live feed must tolerate delay.
7. **Indeterminate, invalid and aborted runs** need a second run. The final result is `result_2_if_repeat`, otherwise `result_1`. 30 tests never gave a valid result, and some of those have only a lab culture result.
8. **The modelled programs** (`initiatives.csv`): outreach injection nurses (R05, 2020) lift adherence from about 63% to 75%; the recall upgrade (R16, 2017) from about 52% to 65%. These are the "modelled programs" the Silver level mentions.
9. Small denominators (C048 has a population of 1,255). Never show a rate without its count.

## 5. Winning strategy: how to stand out when every team uses Claude Code

Every team will produce a Streamlit or React dashboard with charts. Judges score the **thinking**, not the chart count. Five ways to stand out:

1. **Build for one real person.** For example: "Monday morning brief for a remote clinic manager." Every screen answers *what changed, can I trust it, what do I do*.
2. **Respect the rules visibly.** No ranking or league tables: each community is compared **only with its own past** (control chart, same month last year). Many teams will rank communities and break the "no ranking" rule. Make a point of not doing it.
3. **Numbers from code, words from AI, and a check in between.** The AI writes the plain-English read-out. A checker confirms every number in the text against the computed stats before it is shown. A clinic manager then **approves** it before anyone else sees it. That is your answer to "where a person says yes", and it is built into the product, not added on a slide.
4. **Use the HL7 feed.** Most teams will only read the CSVs. Replay the raw HL7 messages as a live stream into a "Data trust" panel: silent analysers, failure rates against control limits, late messages, UTC vs local time. This speaks to the judge from Interfuze and shows technical depth.
5. **Indigenous Data Sovereignty in the design**, not in a disclaimer. The community sees its own data first. Sharing beyond the clinic is opt-in, per community. The "what we would not claim" panel sits inside the app.

A great Bronze beats a broken Gold: get Bronze working by late morning, Silver early afternoon, and keep Gold small.

## 6. Proposed product: "Strep A Pulse" (working name)

| Level | What we ship |
|---|---|
| Bronze | One-page dashboard: tests, positivity and days to treatment by month, filter by community or region; PoCT start date marked on each chart; AI read-out in plain English with a "Draft, not yet approved" badge |
| Silver | Before/after panel (stepped-wedge): time to treatment and same-day treatment before vs after each community's start, against never-PoCT communities; ARF panel that says "not enough evidence yet" with the numbers; **Data trust panel** (quiet communities vs same month last year, silent analysers, failure rates against funnel limits, register-start and reporting-change warnings) |
| Gold | **Approve-and-share workflow** plus **live HL7 sentinel**: replay the HL7 file as a feed, raise an alert when an analyser goes silent or its failure rate breaks the limit, and have the AI draft a short note to the clinic for a person to approve |

**Stack (robust on hackathon wifi):** a Python script parses the CSVs and HL7 into `metrics.json`. A single static HTML page with charts reads that file. Host it on GitHub Pages as the demo link. Pre-generate the AI read-outs, then validate them, so the demo never depends on wifi or an API key.

## 7. Two-minute demo script

1. (15 s) "A clinic manager in a remote community opens this on Monday morning."
2. (35 s) Bronze: tests, positivity and days to treatment; the PoCT start line; the approved plain-English read-out.
3. (35 s) Silver: "PoCT cut time to treatment from 3 days to under half a day. We **don't** claim it reduced ARF yet: here is why."
4. (25 s) Data trust: "This analyser went silent for 11 weeks. This dip is seasonal, so it is not a problem. This 2015 spike is a reporting change, not an outbreak."
5. (10 s) "Nothing leaves the clinic until a person approves it. The community controls its own data."

## 8. Next steps

1. Make the team repo from the template (public), add teammates, and push this file.
2. Build the data pipeline (`build_metrics.py`) and Bronze page. Commit.
3. Silver panels. Commit.
4. Read-out generator, number checker and approve button. Commit.
5. HL7 sentinel (Gold). Commit.
6. Hand-in text, GitHub Pages link, rehearse the demo twice.
