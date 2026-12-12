# Palm Tree – Hack for Hearts

**Project name: Strep A Pulse** *(working name)*

A one-page view of Strep A testing, results and time to treatment for each community, with an AI-drafted update that a person checks and approves before it leaves the clinic.

**Team:** Palm Tree

**Code:** [`namashworks/`](namashworks/), with the full write-up in [`namashworks/README.md`](namashworks/README.md).

## Hand-in

### What it does

It turns the Strep A program data and the raw analyser feed into a dashboard that shows what changed, whether the data can be trusted, and what to check next. Every number in an AI-written update is checked against the data before a person can approve it.

### Who it is for and what they would do with it

For a **remote clinic manager**, or the health team at an **Aboriginal Community Controlled Health Organisation**:

- **Overview:** pick their community, region or period and see tests, the share positive, days from a positive test to treatment, and the share treated the same day, with a plain-English read-out and "things to check" (such as positive tests with no treatment recorded).
- **Did the analyser help?** See whether point-of-care testing sped up treatment, compared with communities still on lab testing, and how the modelled programs did.
- **Can we trust the data?** See duplicate messages, communities going quiet, analysers that went silent, and register changes that are not changes in disease.
- **Write-up:** produce a short update for a community health meeting. Claude drafts it from aggregate facts only, and the page checks every number.
- **Live feed:** watch analyser results arrive and get an alert when an analyser goes silent for longer than chance would explain.

### Where a person says yes

- **Overview read-out:** it starts as a *Draft*. The clinic manager reads it against the charts and approves it by name, per community and period.
- **Write-up:** approval is **blocked** while any number is not in the data. Flagged wording (ranking, claims about cause, mentions of rheumatic fever, anything that looks like a person ID, clinical advice) must be ticked as reviewed. Only an approved write-up can be printed for the community.
- **When:** before anything leaves the clinic, and again whenever the data is refreshed (approval is tied to the data extract).
- **Live feed alerts** are prompts for a person to check the analyser or the clinic connection. Nothing acts on its own.

### How we used the data

**Trusted:**
- The visit, test and treatment tables. They join one to one.
- The raw HL7 feed. We parsed it ourselves, and 6,200 of 6,200 results match the CSV (result, Ct value and device).

**Rules we applied:**
- A test's result is the repeat result if there was a repeat.
- 30 tests never gave a valid analyser result. For those, we used lab culture.
- We group by clinic **local** time: 12% of results change date in UTC.
- Time to result and time to treatment are shown as **two separate measures**. The analyser result takes about 41 minutes, but 29% of treated analyser positives still waited a day or more for treatment, so the remaining gap is the treatment step, not the test.

**Threw out or flagged:**
- 39 resent duplicate HL7 messages, counted once.
- The later visit of 8 same-day duplicate visits, left out of every count.
- 90 follow-ups marked done whose comment says the person moved or could not be found: follow-up is reported both as recorded and without them.
- Counts of 1 to 4 for a single community, shown as "fewer than 5" so no one can be recognised.
- Rates on fewer than 5 tests, which are hidden.
- December 2025, which is a part month.
- WA's 2015 ARF jump, which is notification starting, not disease.
- Five registers that start in 2013 to 2016: their earlier zeros mean no register, not no ARF.
- Seasonal dips, handled by comparing each month with the same month in other years.

**What we found:**
- Once the analyser arrived, positives were treated after **0.45 days instead of 3.23** (95% CI 2.7 to 2.9 days faster).
- Same-day treatment rose from **35% to 71%**.
- Communities still on lab testing barely changed over the same months (3.34 to 3.14 days).
- Outreach injection nurses and the clinic recall upgrade each lifted injections given by about 9 to 10 percentage points.

**Would not claim:**
- **That the analyser reduced rheumatic fever.** There were 391 ARF episodes in the year before and 417 in the year after. Against the comparison group, that fits anything from a 28% fall to a 42% rise.
- That the lab's time to treatment is a pure wait for the result: 731 of 2,043 treated lab positives were treated on symptoms before the culture could have been back.
- That any community is better or worse than another. Nothing is ranked: each community is compared only with its own past.
- That a quiet spell means fewer infections. It may mean fewer visits, or data not arriving.
- Nothing here is about an individual, and nothing diagnoses or triages anyone.

Our full data review (17 traps, each with the decision we made) is in [`docs/data-quality.md`](docs/data-quality.md).

### Demo link

No hosted link yet. To run it locally, open `namashworks/docs/index.html` in a browser: it needs no server, no internet and no libraries. To host it, turn on GitHub Pages for this repo (Settings, Pages, deploy from `main`, root folder). The demo will then be at `https://grace-techdev.github.io/palm-tree-hack-hearts/namashworks/docs/`.

## Ground rules

- Synthetic data only. No real patient or community data goes into any tool or into this repo.
- No diagnosing or triaging patients.
- No scoring or ranking of communities.
- Designed with Indigenous Data Sovereignty and the CARE principles (Collective benefit, Authority to control, Responsibility, Ethics) in mind.

## Getting started

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 src/load_data.py

# Strep A Pulse: rebuild the dashboard data (needs pandas and scipy)
cd namashworks
python3 pipeline/build_metrics.py
python3 pipeline/build_silver.py
python3 pipeline/build_gold.py
```

## About the dataset

Data credit: "Hack for Hearts synthetic dataset, Interfuze", licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). See `LICENSE`. The template's own data documentation follows.

The dataset for the Hack for Hearts hackathon (AI Disrupt Summit, Saturday 12 December 2026, Curtin): synthetic acute rheumatic fever (ARF) and rheumatic heart disease (RHD) register data, synthetic Group A Strep (Strep A) point-of-care testing data, and the testing analyser's HL7 result messages.

> **Read this first.** Everything here is **synthetic**: made up by a script, with no real people, clinics or test results. It is **not clinical trial data**. Region labels are neutral, community and clinic names are invented, and every rate, program and effect is made up, so **do not use it to compare, rank or describe real places or communities**. Not for citation, clinical or policy use. Communities own their real data; this dataset stands in for it so you can build and test tools safely.

### Where it comes from

Generated by Interfuze for the hackathon. Its overall scale is loosely based on public AIHW figures, and the Strep A tables use the fields of the SToPPING ARF data collection form, with invented values. The analyser messages follow the layout of the Roche cobas liat analyser.

### What's in here

| Path | What it is |
|---|---|
| `data/*.csv` | 19 CSV tables, plus `data_dictionary.csv`, which explains every column |
| `data/gas_poct_hl7_messages.txt` | The analyser runs in `gas_poct_runs.csv`, as raw HL7 messages |
| `data/README_POCT_HL7.md` | Guide to the HL7 format and how it joins to the CSVs |

Read the CSVs with any tool you like. Start with `data_dictionary.csv`.

### Tables

| File | Grain | Key columns |
|---|---|---|
| `data_dictionary.csv` | Column | table, column, type, description, allowed_values, blank_pct |
| `regions.csv` | Region (neutral labels such as `NT Region A`) | region_id, jurisdiction, health_region, remoteness, lat, lon |
| `communities.csv` | Community / clinic (invented names) | community_id, community_name, clinic_name, region_id, in_gas_trial (in the Strep A program), poct_start_date (blank = lab testing only, or not in the program) |
| `population.csv` | Region × year × age band × Indigenous status | population (denominators for rates) |
| `age_bands.csv` | Age band | age_band, age_min, age_max |
| `patients.csv` | Person on register | patient_id, sex, date_of_birth, indigenous_status, indigenous_status_detail, region_id, community_id, register_entry_date, death_date, current_priority |
| `arf_episodes.csv` | ARF episode | episode_id, patient_id, onset_date, diagnosis_certainty, episode_type, age_at_onset, carditis, polyarthritis, chorea, preceding_gas_visit_id |
| `rhd_diagnoses.csv` | RHD diagnosis | rhd_id, patient_id, diagnosis_date, severity_at_diagnosis, priority_at_diagnosis, previous_arf |
| `prophylaxis_doses.csv` | Scheduled BPG injection | dose_id, patient_id, scheduled_date, given_date, status, interval_days |
| `echocardiograms.csv` | Echo | echo_id, patient_id, echo_date, severity_finding |
| `surgery.csv` | Valve surgery | surgery_id, patient_id, surgery_date, procedure_type |
| `initiatives.csv` | Government / community initiative | initiative_id, name, type, region_ids (`;` separated), start_date, end_date, effect_on |
| `gas_participants.csv` | Strep A program participant | participant_id, sex, date_of_birth, indigenous_status, community_of_residence, consent_date, patient_id (link to register) |
| `gas_visits.csv` | Clinic presentation | visit_id, participant_id, community_id, visit_date, recruitment_source, diagnosis, skin_sores_present, number_of_lesions, eligible_for_poct_trial (No = no test row), poct_available |
| `gas_tests.csv` | Strep A test (eligible visits only) | test_id, visit_id, test_type (PoCT / Laboratory culture), result_1, result_2_if_repeat, result_turnaround_hours, sample_sent_to_lab, lab_culture_result |
| `gas_poct_runs.csv` | cobas liat instrument run (PoCT only; a repeat is a second run) | run_id, test_id, sample_id, message_control_id, interpretation, ct_value, abort_reason, device_serial, tube_lot, operator, analysis_datetime_utc |
| `gas_poct_hl7_messages.txt` | One HL7 v2.5 ORU^R30 message per run (format guide: `data/README_POCT_HL7.md`) | Joins to gas_poct_runs on message_control_id / sample_id |
| `gas_treatment.csv` | Treatment after test | treatment_id, visit_id, treatment_date, treatment_administered, days_to_treatment, referred_for_follow_up |
| `gas_outcomes.csv` | Follow up | outcome_id, visit_id, follow_up_completed, repeat_poct_performed, adverse_event_reported |
| `monthly_counts.csv` | Region × month (convenience) | arf_cases, arf_recurrent, rate_per_100k_indigenous |
| `adherence_summary.csv` | Patient × year (convenience) | doses_scheduled, doses_given, adherence_pct, met_80pct_target, delivery_band |

### Joining the tables

- Register tables join on `patient_id` and `region_id`; Strep A tables on `visit_id` and `participant_id`.
- `gas_participants.patient_id` and `arf_episodes.preceding_gas_visit_id` connect the Strep A program to the register.
- A test's final result is `result_2_if_repeat` if present, otherwise `result_1`. If a PoCT test never gave a valid result, see `lab_culture_result`.
- CSV dates and times are clinic local time; HL7 times are UTC.

### Licence

[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): use and adapt it freely for non-commercial work, as long as you credit "Hack for Hearts synthetic dataset, Interfuze". See `LICENSE`.

### Trademarks

COBAS and LIAT are trademarks of Roche. This synthetic dataset is not produced, endorsed or validated by Roche.
