# Data model

How the 19 CSV tables and the HL7 file fit together. Every key, cardinality and row count below was checked against the files in `data/` (no orphan foreign keys and no duplicate primary keys anywhere).

For a concrete walk-through of one synthetic person through every table, see [example-journey.md](example-journey.md).

## Overview: four groups and two bridges

The Strep A program (2023-2025) and the ARF/RHD register (2010-2025) are separate systems. Only two columns connect them (the thick orange links).

```mermaid
flowchart LR
  subgraph PLACE["Place"]
    regions --- communities
    regions --- population
    age_bands --- population
  end
  subgraph REG["ARF/RHD register 2010-2025"]
    patients --- arf_episodes
    patients --- rhd_diagnoses
    patients --- prophylaxis_doses
    patients --- echocardiograms
    patients --- surgery
    patients --- adherence_summary
    monthly_counts
  end
  subgraph GAS["Strep A program 2023-2025"]
    gas_participants --- gas_visits
    gas_visits --- gas_tests
    gas_tests --- gas_poct_runs
    gas_poct_runs --- hl7["HL7 messages (txt)"]
    gas_visits --- gas_treatment
    gas_visits --- gas_outcomes
  end
  subgraph CTX["Context"]
    initiatives
  end
  communities --- patients
  regions --- monthly_counts
  communities --- gas_participants
  communities --- gas_visits
  regions --- initiatives
  gas_participants ==>|"BRIDGE 1: patient_id"| patients
  arf_episodes ==>|"BRIDGE 2: preceding_gas_visit_id"| gas_visits
  linkStyle 20,21 stroke:#d9480f,stroke-width:4px
```

## Full entity-relationship diagram

```mermaid
erDiagram
  %% ---------- Place ----------
  regions {
    string region_id PK
    string jurisdiction "NT WA QLD SA NSW"
    string health_region
    string remoteness
    int pop_indigenous
  }
  communities {
    string community_id PK
    string clinic_name UK "one clinic, one analyser"
    string region_id FK
    int population
    string in_gas_trial "Yes 43 / No 16"
    date poct_start_date "blank = lab only"
  }
  population {
    string region_id FK
    int year
    string age_band FK
    string indigenous_status
    int population
  }
  age_bands {
    string age_band PK
    int age_min
    int age_max
  }

  %% ---------- ARF/RHD register ----------
  patients {
    string patient_id PK
    string sex
    date date_of_birth
    string region_id FK
    string community_id FK
    date register_entry_date
    date death_date
    int current_priority
  }
  arf_episodes {
    string episode_id PK
    string patient_id FK
    date onset_date
    string episode_type
    int age_at_onset
    string preceding_gas_visit_id FK "BRIDGE 2"
  }
  rhd_diagnoses {
    string rhd_id PK
    string patient_id FK "max one per patient"
    date diagnosis_date
    string severity_at_diagnosis
  }
  prophylaxis_doses {
    string dose_id PK
    string patient_id FK
    date scheduled_date
    date given_date "blank = missed"
    string status
  }
  echocardiograms {
    string echo_id PK
    string patient_id FK
    date echo_date
    string severity_finding
  }
  surgery {
    string surgery_id PK
    string patient_id FK
    date surgery_date
    string procedure_type
  }
  adherence_summary {
    string patient_id FK
    int year "PK with patient_id"
    int doses_scheduled
    int doses_given
    string delivery_band
  }
  monthly_counts {
    string region_id FK
    string year_month "PK with region_id"
    int arf_cases
    float rate_per_100k_indigenous
  }

  %% ---------- Strep A program ----------
  gas_participants {
    string participant_id PK
    string community_of_residence FK
    string community_currently_staying_in FK
    date consent_date "= first visit"
    string patient_id FK "BRIDGE 1, 349 filled"
  }
  gas_visits {
    string visit_id PK
    string participant_id FK
    string community_id FK
    string clinic_where_tested FK "communities.clinic_name"
    date visit_date "clinic local"
    string eligible_for_poct_trial "No = no test row"
    string poct_available
  }
  gas_tests {
    string test_id PK
    string visit_id FK "max one per visit"
    string test_type "PoCT or Laboratory culture"
    string result_1
    string result_2_if_repeat
    float result_turnaround_hours
    string lab_culture_result
  }
  gas_poct_runs {
    string run_id PK
    string test_id FK
    string visit_id FK
    int run_sequence "1 or 2"
    string message_control_id UK "MSH-10"
    string sample_id "PID-3, S + visit number"
    string device_serial
    string clinic_name FK
    string analysis_datetime_utc "UTC"
  }
  hl7_messages {
    string MSH_10 FK "message_control_id"
    string PID_3 "sample_id"
    string OBX_5 "interpretation"
    string OBX_19 "analysis time UTC"
  }
  gas_treatment {
    string treatment_id PK
    string visit_id FK "one per tested visit"
    date treatment_date
    string treatment_administered
    int days_to_treatment
  }
  gas_outcomes {
    string outcome_id PK
    string visit_id FK "one per tested visit"
    string follow_up_completed
    string repeat_poct_performed "do not use, see data-quality"
  }

  %% ---------- Context ----------
  initiatives {
    string initiative_id PK
    string region_ids "semicolon list of region_id"
    date start_date
    string effect_on "incidence adherence reporting"
  }

  %% ---------- Relationships ----------
  regions ||--o{ communities : contains
  regions ||--o{ population : "has rows"
  age_bands ||--o{ population : bands
  regions ||--o{ patients : "home region"
  communities ||--o{ patients : "home community"
  regions ||--o{ monthly_counts : "region-month"
  regions }o--o{ initiatives : "region_ids list"

  patients ||--o{ arf_episodes : has
  patients ||--o| rhd_diagnoses : has
  patients ||--o{ prophylaxis_doses : scheduled
  patients ||--o{ echocardiograms : has
  patients ||--o{ surgery : has
  patients ||--o{ adherence_summary : "patient-year"

  communities ||--o{ gas_participants : "lives in"
  communities ||--o{ gas_visits : "visit community"
  gas_participants ||--|{ gas_visits : attends
  gas_visits ||--o| gas_tests : "tested if eligible"
  gas_tests ||--o{ gas_poct_runs : "PoCT 1-2 runs, lab 0"
  gas_poct_runs ||--|{ hl7_messages : "sent as (39 resent twice)"
  gas_visits ||--o| gas_treatment : "if tested"
  gas_visits ||--o| gas_outcomes : "if tested"

  patients |o--o| gas_participants : "BRIDGE 1 patient_id"
  gas_visits |o--o| arf_episodes : "BRIDGE 2 preceding_gas_visit_id"
```

## The two bridges

| Bridge | From | To | Rows linked | Notes |
|---|---|---|---|---|
| 1 | `gas_participants.patient_id` | `patients.patient_id` | 349 of 8,133 participants (4.3%) | One-to-one: no patient appears twice. Sex, date of birth, community and Indigenous status all agree on both sides. Most participants are not on the register, which is expected. |
| 2 | `arf_episodes.preceding_gas_visit_id` | `gas_visits.visit_id` | 49 of 7,702 episodes | Each visit links to at most one episode. The visit is always 16-42 days before onset, and the visit's participant is always the same person as the episode's patient. 49 is too few to estimate anything. |

## One visit, end to end

1. A participant (`gas_participants`, e.g. `G00001`) comes to their community's clinic. A row is created in `gas_visits` (`V000001`) with the clinic-local `visit_date`, the diagnosis and whether PoCT was available that day.
2. If `eligible_for_poct_trial = Yes`, one row is created in `gas_tests` (`T000001`, same number as the visit). `test_type` is `PoCT` if the community had started PoCT by that date, otherwise `Laboratory culture`.
3. For a PoCT test, the analyser creates one run in `gas_poct_runs` (`run_sequence = 1`). If that run is Invalid, Indeterminate or Aborted, a second run (`run_sequence = 2`) is done on the same sample. Each run is also sent as an HL7 message: `message_control_id` = MSH-10 and `sample_id` (`S000001`) = PID-3. Lab culture tests have no runs.
4. The test row summarises the runs: `result_1` is the first run, `result_2_if_repeat` the repeat. Some PoCT samples are also sent to the lab (`lab_culture_result`), which gives a reference result.
5. One `gas_treatment` row records whether and when the person was treated (`days_to_treatment` from the visit date), and one `gas_outcomes` row records follow-up.

## Row counts

| Group | Table | Rows | Grain |
|---|---|---|---|
| Place | regions | 20 | region |
| Place | communities | 59 | community (43 in the program, 38 with a PoCT start date) |
| Place | population | 3,840 | region × year × age band × Indigenous status |
| Place | age_bands | 6 | age band |
| Register | patients | 10,394 | person |
| Register | arf_episodes | 7,702 | ARF episode (5,387 first, 2,315 recurrent) |
| Register | rhd_diagnoses | 7,441 | person with RHD |
| Register | prophylaxis_doses | 568,433 | scheduled injection |
| Register | echocardiograms | 58,148 | echo |
| Register | surgery | 1,987 | operation |
| Register | adherence_summary | 52,461 | patient × year |
| Register | monthly_counts | 3,840 | region × month (2010-01 to 2025-12) |
| Program | gas_participants | 8,133 | person |
| Program | gas_visits | 12,567 | visit (11,509 eligible and tested, 1,058 not eligible) |
| Program | gas_tests | 11,509 | test (5,922 PoCT, 5,587 lab culture) |
| Program | gas_poct_runs | 6,200 | analyser run (5,922 first + 278 repeats) |
| Program | gas_poct_hl7_messages.txt | 6,239 messages | 6,200 unique runs + 39 identical resent copies |
| Program | gas_treatment | 11,509 | tested visit |
| Program | gas_outcomes | 11,509 | tested visit |
| Context | initiatives | 6 | initiative |

## Gotchas

- **Final test result** = `result_2_if_repeat` if it is filled, otherwise `result_1`. 278 PoCT tests needed a repeat; 30 of those were still Invalid after the repeat, so they have no PoCT result (all 30 were also sent to the lab).
- **Time zones.** CSV dates and times (`visit_date`, `sample_collection_date/_time`, `treatment_date`) are clinic local. HL7 times and the `*_utc` columns in `gas_poct_runs` are UTC. 716 of 6,200 runs (11.5%) fall on the previous calendar day in UTC. Convert to local time (WA UTC+8, NT +9:30, SA +9:30/+10:30, QLD +10, NSW +10/+11) before grouping by date. `src/clean_data.py` adds `analysis_date_local`.
- **No test row for ineligible visits.** The 1,058 visits with `eligible_for_poct_trial = No` have no test, treatment or outcome row. Use visits for "presentations" and tests for "tests done".
- **participant_id is not patient_id.** `G…` IDs are program participants, `P…` IDs are register patients. Only 349 participants have a `patient_id`.
- **The visit's community is where the person lives.** `gas_visits.community_id` always equals `community_of_residence` and the clinic always matches the community. 715 visits are by people recorded as currently staying in another community.
- **The analyser never knows the person.** HL7 messages carry only the sample ID (`S` + visit number). Device serial and MAC each map to exactly one clinic.
- **PoCT start dates are staggered** from 2023-07 to 2025-01. Five program communities never got PoCT (lab only throughout), and 16 communities are not in the program at all (they appear only in the register).
- **Register timing.** Patients join the register 1-14 days after their first ARF onset, so use `onset_date`, not `register_entry_date`, for timing.
- **Data ends 15 December 2025** for the program; December 2025 is a half month.
