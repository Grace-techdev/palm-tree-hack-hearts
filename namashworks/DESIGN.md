# Strep A Pulse: system design (HLD)

The design principle: **identity stays where care happens; only counts leave the clinic, and only if the community says so.** Predictions are made for **services** (stock, outreach, staffing, programs), never for people.

## Context diagram

```mermaid
flowchart LR
  subgraph C["1. Inside the clinic (identified data)"]
    AN["Point-of-care analyser<br/>HL7 result, sample ID only"]
    PRS["Clinic patient record system<br/>identity, Medicare number, IHI<br/>visits, tests, treatment, recalls"]
    LAB["Pathology lab<br/>culture results"]
    ST["Clinic staff<br/>care for the person"]
    AN -- "HL7 results" --> PRS
    LAB -- "culture results" --> PRS
    ST -- "care" --> PRS
  end
  subgraph G["2. Community data governance"]
    GW["Aggregation gateway<br/>counts per community per month<br/>small numbers suppressed<br/>identifiers and sample IDs stripped<br/>duplicate messages removed"]
    BRD["Community data board<br/>sets sharing rules, can switch off"]
    BRD -- "rules" --> GW
  end
  subgraph P["3. Strep A Pulse (aggregates only)"]
    DM["Device monitor<br/>(Live feed)"]
    TC["Trust checks"]
    DB["Dashboards and<br/>service forecasts"]
    WU["Write-up and<br/>number checker"]
    AI["AI (Claude)<br/>sees the facts list only"]
    AUD["Audit log"]
    WU <--> AI
  end
  subgraph D["4. People who decide"]
    CM["Clinic manager"]
    RM["Regional manager"]
    CMT["Community meeting"]
  end
  PRS -- "records" --> GW
  AN -. "device events (no sample IDs), via gateway" .-> GW
  GW -- "counts only" --> TC & DB & WU & DM
  DM -- "alerts" --> CM
  DB -- "suggestions" --> RM
  WU -- "draft to approve" --> CM
  CM -- "approved update" --> CMT
  CM & RM -- "decisions" --> AUD
```

**Medicare numbers and IHIs never cross the clinic boundary.**

## Components

| Component | Purpose | In this hackathon build |
|---|---|---|
| Point-of-care analyser | Strep A result in about 40 minutes; sends HL7 ORU^R30 with a sample ID only | `data/gas_poct_hl7_messages.txt` |
| Clinic patient record system | Identity, Medicare and IHI (billing, My Health Record, care), visits, tests, treatment, injection recalls | The synthetic CSVs stand in for it |
| Aggregation gateway | Runs inside the clinic or ACCHO. Aggregates to community and month, suppresses small cells, strips identifiers, removes duplicate HL7 messages | `pipeline/build_*.py` |
| Community data board | Owns the sharing rules (CARE principles, Maiam nayri Wingara); can switch any feed off | Described, not simulated |
| Device monitor | Device health from the feed: silences, failures, late or duplicate messages | **Live feed** tab |
| Trust checks | Reconciles feed against records, local time, quiet clinics, failure funnel, register traps | **Can we trust the data?** tab |
| Dashboards and forecasts | Trends, before and after, service-level forecasts with backtested ranges, rule-based suggestions | **Overview**, **Did the analyser help?**, **Plan ahead** tabs |
| Write-up and number checker | AI drafts from aggregate facts; every number checked; red numbers block approval | **Write-up** tab |
| Audit log | Who approved or declined what, and when; approvals tied to the data extract | Browser local storage in the demo |

## Data crossing each boundary

| From → to | Sent | Never sent | Control |
|---|---|---|---|
| Analyser → clinic system | HL7 result + sample ID | Name, Medicare, IHI (the analyser never knows the person) | Clinic links the sample to the visit |
| Clinic → gateway | Visits, tests, results, treatment dates | Nothing leaves before aggregation | Gateway runs inside the clinic or ACCHO |
| Gateway → Strep A Pulse | Counts per community per month | Any identifier or single person's record | Community board rules; can be switched off |
| Strep A Pulse → AI | Facts list for one area and period | Anything person-level | Prompt shown in full; output number-checked |
| Strep A Pulse → people | Dashboards, alerts, suggestions, drafts | Community rankings, scores for people | Named approval; audit log |

## Predictions and the policies they trigger (Plan ahead)

| Forecast (region or clinic) | Rule (written out on screen) | Suggestion | Who decides |
|---|---|---|---|
| Positive tests, next 3 months | Low end of the 80% range above the last 3 months, **and** last year's forecasts here within ±40% | Plan extra skin-sore and sore-throat outreach | Regional manager, with community-controlled clinics |
| Analyser tests per clinic | Expected tests + 4.7% repeats + a buffer | Order analyser tubes | Program logistics officer |
| Clinic visits against the same months in other years | Clearly below usual (Poisson test) | Call the clinic to check | Regional manager |
| Program evidence (difference in differences) | Clear improvement in injections given | Consider extending the program | Health service executive, with community boards |

**Forecast method:**
- Start from the same calendar month in the last two years, adjusted for the trend.
- Scale by last year's median miss.
- Give an 80% range from a backtest on 2025.
- Across all communities, monthly tests were within about ±10%. Single regions were ±15% to ±39%, and both are shown on screen.

## Why not link predictions to Medicare cards?

- **Ground rules:** no diagnosing, triaging or scoring of people, and no ranking of communities.
- **Law:**
  - Medicare numbers are government identifiers; the Privacy Act (APP 9) limits adopting or using them beyond permitted purposes.
  - Healthcare identifiers (IHIs) have their own Act with strict permitted uses.
- **Sovereignty:** centrally scoring identifiable Aboriginal and Torres Strait Islander people runs against Indigenous Data Sovereignty.
- **Where identified work belongs:** identified recall lists (for example, overdue injections) belong in the clinic system, run by the clinic for care.

## Production path (beyond the hackathon)

1. Gateway as a small service inside each ACCHO, receiving HL7 over MLLP from the analyser middleware and a nightly extract from the clinic system.
2. Aggregates pushed to the analytics store only under the community board's data agreement.
3. Hosting in Australia; no person-level data in analytics, so a breach exposes no individual.
4. Approvals and decisions written to an append-only audit log, not browser storage.
5. AI access through the health service's approved tenancy; prompts and outputs logged.
