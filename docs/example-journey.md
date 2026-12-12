# Example journey: one person through the tables

This follows one **synthetic** person through every table they appear in, to show how the data model fits together. The person is invented, like all data in this repo. The diagram explains the data model only; it is not a way to flag or review individuals (hackathon rule: no diagnosing or triaging patients).

The person is register patient `P05387`, who is also program participant `G07533`: female, born 2007-11-01, Aboriginal, living in community C040 (Brolga Valley, region R12 "QLD Region B", Brolga Valley Clinic, PoCT since 2024-03-01). Every value below was checked against `data/`.

Legend: blue = Strep A program tables, green = ARF/RHD register tables, orange = a bridge between the two, dashed border = a step where the chain of care broke.

```mermaid
flowchart TB
  S1["<b>1. 2024-07-16 - Joins the Strep A program</b><br/>Consents at Brolga Valley Clinic, age 16<br/>gas_participants G07533<br/>patient_id = P05387 -> BRIDGE 1 to the register"]
  S2["<b>2. 2024-07-16 - Clinic visit</b><br/>GAS impetigo, 2 skin sores, fever<br/>gas_visits V011632"]
  S3["<b>3. 2024-07-16 - PoCT test: Strep A detected</b><br/>Swab collected 12:10, result in 0.4 h<br/>gas_tests T011632<br/>gas_poct_runs L001684, Ct 29.39<br/>analysed 02:28 UTC = 12:28 local QLD<br/>HL7 message 9680782b..., sample S011632"]
  S4["<b>4. 2024-07-18 - Treated with BPG injection</b><br/>days_to_treatment = 2<br/>fast result, slower treatment<br/>gas_treatment R011632"]
  S5["<b>5. Follow-up</b><br/>follow_up_completed = Yes<br/>but comment = Not located at follow up<br/>gas_outcomes O011632 (data trap)"]
  S6["<b>6. 2024-08-08 - ARF onset, 23 days after the visit</b><br/>Probable, first episode, age 16<br/>arf_episodes E07702<br/>preceding_gas_visit_id = V011632 -> BRIDGE 2<br/>counted in monthly_counts R12 2024-08"]
  S7["<b>7. 2024-08-16 - Added to the ARF/RHD register</b><br/>BPG injections every 28 days start<br/>patients P05387, prophylaxis_doses"]
  S8["<b>8. 2024-10-25 - Severe RHD, priority 1</b><br/>rhd_diagnoses D02434<br/>echocardiograms H017320<br/>later echos 2025-05-24 and 2025-11-08 still severe"]
  S9["<b>9. 2025-01-07 - Outreach visit, diagnosis RHD</b><br/>Not eligible for a Strep A test<br/>so no test, treatment or outcome rows<br/>gas_visits V011677"]
  S10["<b>10. 2025-02-27 - Aortic valve replacement, age 17</b><br/>surgery S00605"]
  S11["<b>11. 2024-08 to 2025-11 - Monthly injections</b><br/>16 scheduled: 3 on time, 3 late, 10 missed<br/>adherence 60% in 2024, 27.3% in 2025<br/>prophylaxis_doses, adherence_summary"]

  S1 --> S2 --> S3 --> S4 --> S5
  S5 -. "23 days later" .-> S6
  S6 --> S7 --> S8 --> S9 --> S10 --> S11

  classDef program fill:#dbe9ff,stroke:#1c5fbf,color:#0b2a55
  classDef register fill:#dcf5e3,stroke:#1f7a3a,color:#0d3319
  classDef bridge fill:#ffe8d6,stroke:#d9480f,stroke-width:3px,color:#5a1d00
  classDef broke stroke-dasharray:6 4,stroke-width:3px
  class S2,S3,S9 program
  class S4,S5 program
  class S7,S8,S10,S11 register
  class S1,S6 bridge
  class S4,S5,S11 broke
```

## The same journey as a table

| Step | Date | What happened | Table | ID(s) | Links to |
|---|---|---|---|---|---|
| 1 | 2024-07-16 | Consents to the program | `gas_participants` | G07533 | `patient_id` P05387 (bridge 1) |
| 2 | 2024-07-16 | Clinic visit: GAS impetigo, 2 sores, fever | `gas_visits` | V011632 | `participant_id` G07533 |
| 3 | 2024-07-16 | PoCT swab at 12:10, Strep A detected in 0.4 h | `gas_tests`, `gas_poct_runs`, HL7 file | T011632, L001684, message 9680782b-9119-47f8-9c17-b3d333804b15, sample S011632 | `visit_id` V011632 |
| 4 | 2024-07-18 | BPG injection, 2 days after the visit | `gas_treatment` | R011632 | `visit_id` V011632 |
| 5 | (no date) | Follow-up marked Yes, comment "Not located at follow up" | `gas_outcomes` | O011632 | `visit_id` V011632 |
| 6 | 2024-08-08 | ARF onset (Probable, first episode, age 16) | `arf_episodes`, `monthly_counts` | E07702; R12 2024-08 (2 cases that month) | `preceding_gas_visit_id` V011632 (bridge 2) |
| 7 | 2024-08-16 | Added to register; 28-day BPG schedule starts | `patients`, `prophylaxis_doses` | P05387; first dose X0348309 | `community_id` C040, `region_id` R12 |
| 8 | 2024-10-25 | Severe RHD, priority 1 | `rhd_diagnoses`, `echocardiograms` | D02434; H017320, H017321, H017322 | `patient_id` P05387 |
| 9 | 2025-01-07 | Outreach visit, RHD, not eligible for a test | `gas_visits` | V011677 | no test, treatment or outcome row |
| 10 | 2025-02-27 | Aortic valve replacement, age 17 | `surgery` | S00605 | `patient_id` P05387 |
| 11 | 2024-08 to 2025-11 | 16 injections due: 3 on time, 3 late, 10 missed | `prophylaxis_doses`, `adherence_summary` | X0348309-X0348324; 2024: 60%, 2025: 27.3% | `patient_id` + `year` |

## What this example shows about the data

- **Two IDs for one person.** In the program she is `G07533`; in the register she is `P05387`. Only `gas_participants.patient_id` joins them (bridge 1). Most participants have no `patient_id`.
- **One visit number runs through the whole program chain.** V011632 → T011632 → R011632 → O011632, and the analyser sample ID is S011632. The run ID (L001684) and HL7 message ID use their own numbering, so join runs on `test_id`, `visit_id` or `message_control_id`.
- **Time zones.** The run was analysed at 02:28 UTC, which is 12:28 in Queensland on the same day. In NT or other eastern states an early-morning run can fall on the previous UTC date.
- **Bridge 2 runs backwards.** The ARF episode points back to the program visit 23 days earlier (`preceding_gas_visit_id`), not the other way round. Only 49 episodes have this link.
- **Not every visit has a test.** Visit V011677 was not eligible, so it has no test, treatment or outcome row.
- **Data traps show up even in one person:** treatment 2 days after a 0.4-hour result, and follow-up marked done although she was not located (see [data-quality.md](data-quality.md), issues 16 and 17).
