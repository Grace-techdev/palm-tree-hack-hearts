"""Apply the data-quality decisions in docs/data-quality.md and write cleaned files to data/clean/.

Run from the repo root:  python3 -I src/clean_data.py

What it does (nothing is silently deleted; every decision is visible in a flag or in issues.csv):
- gas_poct_hl7: parses the HL7 file, drops the 39 byte-identical resent messages, adds clinic-local time.
- gas_visits / gas_tests / gas_treatment / gas_outcomes / gas_poct_runs: adds a `flags` column
  (semicolon separated) and an `exclude_from_counts` column for same-day duplicate visits.
- gas_tests: adds `final_result` (result_2_if_repeat if present, else result_1), `has_valid_poct_result`
  and `treatment_after_visit_day` (PoCT positive but treated 1+ days after the visit).
- gas_outcomes: flags follow-up marked Yes where the comment says the person moved or was not located.
- gas_participants / patients: flags possible duplicate people (same sex, date of birth and community). Kept.
- monthly_counts / arf_episodes: flags rows affected by the I03 reporting change (R06-R10 from 2015).
- community_month_activity.csv: visits per community-month compared only with that community's own history.
- issues.csv: one row per flagged record (table, id, issue).

Register tables with no change (regions, communities, population, age_bands, rhd_diagnoses,
prophylaxis_doses, echocardiograms, surgery, adherence_summary, initiatives) are not copied: read them from data/.
"""

from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
OUT_DIR = DATA_DIR / "clean"

DATA_END = pd.Timestamp("2025-12-15")  # last visit date in the Strep A program data
PARTIAL_MONTH = "2025-12"  # only 1-15 December 2025 is present
REPORTING_CHANGE_REGIONS = {"R06", "R07", "R08", "R09", "R10"}  # initiative I03
REPORTING_CHANGE_START = "2015-01-01"
TIMEZONES = {
    "NT": "Australia/Darwin",
    "WA": "Australia/Perth",
    "QLD": "Australia/Brisbane",
    "SA": "Australia/Adelaide",
    "NSW": "Australia/Sydney",
}
FAILED_RESULTS = {
    "Assay Invalid. Repeat Assay.",
    "Strep A Indeterminate. Repeat Assay.",
    "Error Assay Aborted.",
}

issues: list[dict] = []


def read(name: str) -> pd.DataFrame:
    """Read a CSV as text so values are written back exactly as supplied."""
    return pd.read_csv(DATA_DIR / f"{name}.csv", dtype=str, keep_default_na=False)


def add_flag(df: pd.DataFrame, mask: pd.Series, flag: str, table: str, id_col: str) -> None:
    """Append `flag` to the flags column where mask is true and log each row to issues."""
    mask = pd.Series(np.asarray(mask, dtype=bool), index=df.index)
    df.loc[mask, "flags"] = df.loc[mask, "flags"].map(lambda f: f"{f};{flag}" if f else flag)
    issues.extend({"table": table, "record_id": rid, "issue": flag} for rid in df.loc[mask, id_col])


def parse_hl7(path: Path) -> pd.DataFrame:
    """Parse the HL7 file into one row per message (before de-duplication)."""
    text = path.read_text(encoding="utf-8")
    body = "\n".join(line for line in text.splitlines() if not line.startswith("#"))
    rows = []
    for raw in (m.strip() for m in body.split("\n\n")):
        if not raw:
            continue
        segments = [line.split("|") for line in raw.splitlines()]
        msh = segments[0]
        pid = next(s for s in segments if s[0] == "PID")
        obr = next(s for s in segments if s[0] == "OBR")
        ntes = [s for s in segments if s[0] == "NTE"]
        obxs = [s for s in segments if s[0] == "OBX"]
        run_obx = obxs[0]
        result_obx = next(s for s in obxs if s[2] == "ST")
        ct_obx = next(s for s in obxs if s[2] == "NM" and "99_ROC" in s[3])
        details = dict(kv.split("=", 1) for kv in ntes[0][3].split(";"))
        ct = ct_obx[5].strip('"')
        rows.append(
            {
                "message_control_id": msh[9],
                "message_datetime_utc": msh[6],
                "sample_id": pid[3],
                "operator": obr[34] if len(obr) > 34 else "",
                "run_number": details.get("Run", ""),
                "device_serial": details.get("Device", ""),
                "tube_lot": details.get("TubeLot", ""),
                "device_mac": run_obx[18] if len(run_obx) > 18 else "",
                "analysis_datetime_utc": run_obx[19] if len(run_obx) > 19 else "",
                "interpretation": result_obx[5],
                "ct_value_full": ct,
                "regulatory_note": ntes[1][3] if len(ntes) > 1 else "",
                "raw_message": raw,
            }
        )
    return pd.DataFrame(rows)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    regions = read("regions")
    communities = read("communities")
    comm = communities.merge(regions[["region_id", "jurisdiction"]], on="region_id")
    tz_by_clinic = comm.set_index("clinic_name")["jurisdiction"].map(TIMEZONES)

    visits = read("gas_visits")
    tests = read("gas_tests")
    treatment = read("gas_treatment")
    outcomes = read("gas_outcomes")
    runs = read("gas_poct_runs")
    participants = read("gas_participants")
    patients = read("patients")
    arf = read("arf_episodes")
    monthly = read("monthly_counts")
    for df in (visits, tests, treatment, outcomes, runs, participants, patients, arf, monthly):
        df["flags"] = ""

    # --- 1. Same-day duplicate visits: keep the first visit_id, flag the later one and exclude it from visit counts.
    visits = visits.sort_values("visit_id").reset_index(drop=True)
    dup_later = visits.duplicated(["participant_id", "visit_date"], keep="first")
    dup_any = visits.duplicated(["participant_id", "visit_date"], keep=False)
    add_flag(visits, dup_any & ~dup_later, "duplicate_visit_same_day_kept", "gas_visits", "visit_id")
    add_flag(visits, dup_later, "duplicate_visit_same_day_excluded", "gas_visits", "visit_id")
    visits["exclude_from_counts"] = dup_later.map({True: "Yes", False: "No"})
    excluded_visits = set(visits.loc[dup_later, "visit_id"])
    for df, table, id_col in (
        (tests, "gas_tests", "test_id"),
        (treatment, "gas_treatment", "treatment_id"),
        (outcomes, "gas_outcomes", "outcome_id"),
        (runs, "gas_poct_runs", "run_id"),
    ):
        mask = df["visit_id"].isin(excluded_visits)
        add_flag(df, mask, "on_duplicate_visit", table, id_col)
        df["exclude_from_counts"] = mask.map({True: "Yes", False: "No"})

    # --- 2. Partial final month (1-15 December 2025).
    add_flag(visits, visits["visit_date"].str[:7] == PARTIAL_MONTH, "partial_month_2025_12", "gas_visits", "visit_id")
    add_flag(tests, tests["sample_collection_date"].str[:7] == PARTIAL_MONTH, "partial_month_2025_12", "gas_tests", "test_id")

    # --- 3. PoCT analyser outage: community had started PoCT but the visit says poct_available = No.
    v = visits.merge(communities[["community_id", "poct_start_date"]], on="community_id", how="left")
    outage = (v["poct_start_date"] != "") & (v["visit_date"] >= v["poct_start_date"]) & (v["poct_available"] == "No")
    add_flag(visits, outage.to_numpy(), "poct_unavailable_after_start", "gas_visits", "visit_id")

    # --- 4. Final result and tests with no valid PoCT result even after a repeat.
    tests["final_result"] = np.where(tests["result_2_if_repeat"] != "", tests["result_2_if_repeat"], tests["result_1"])
    is_poct = tests["test_type"] == "PoCT"
    tests["first_run_failed"] = np.where(is_poct & tests["result_1"].isin(FAILED_RESULTS), "Yes", "No")
    no_valid = is_poct & tests["final_result"].isin(FAILED_RESULTS)
    tests["has_valid_poct_result"] = np.where(is_poct, np.where(no_valid, "No", "Yes"), "")
    add_flag(tests, no_valid, "no_valid_poct_result_after_repeat", "gas_tests", "test_id")

    # --- 5. Fields that contradict each other (kept, but not used for analysis).
    v = visits.set_index("visit_id")
    sores = tests["visit_id"].map(v["skin_sores_present"])
    add_flag(tests, (sores == "No") & (tests["skin_sample_site"] != ""), "skin_site_without_sores", "gas_tests", "test_id")
    add_flag(tests, (sores == "Yes") & (tests["skin_sample_site"] == ""), "sores_without_skin_site", "gas_tests", "test_id")
    repeated_visits = set(runs.loc[runs["run_sequence"] == "2", "visit_id"])
    has_repeat_run = outcomes["visit_id"].isin(repeated_visits)
    add_flag(outcomes, (outcomes["repeat_poct_performed"] == "Yes") & ~has_repeat_run, "repeat_poct_yes_but_no_repeat_run", "gas_outcomes", "outcome_id")
    add_flag(outcomes, (outcomes["repeat_poct_performed"] == "No") & has_repeat_run, "repeat_poct_no_but_repeat_run", "gas_outcomes", "outcome_id")
    contradicting = outcomes["comments"].isin(["Moved to another community", "Not located at follow up"])
    add_flag(outcomes, (outcomes["follow_up_completed"] == "Yes") & contradicting, "follow_up_yes_but_comment_contradicts", "gas_outcomes", "outcome_id")

    # --- 5b. PoCT positive but treated on a later day: report time to result and time to treatment separately.
    tx = tests["visit_id"].map(treatment.set_index("visit_id")["days_to_treatment"])
    late_tx = is_poct & (tests["final_result"] == "Strep A detected") & (pd.to_numeric(tx, errors="coerce") >= 1)
    tests["treatment_after_visit_day"] = np.where(late_tx, "Yes", "No")
    add_flag(tests, late_tx, "poct_positive_treated_after_visit_day", "gas_tests", "test_id")

    # --- 6. Possible duplicate people (same sex, date of birth and community). Kept: most look like coincidences.
    add_flag(participants, participants.duplicated(["sex", "date_of_birth", "community_of_residence"], keep=False), "possible_duplicate_person", "gas_participants", "participant_id")
    add_flag(patients, patients.duplicated(["sex", "date_of_birth", "community_id"], keep=False), "possible_duplicate_person", "patients", "patient_id")

    # --- 7. Reporting change I03: ARF counts in R06-R10 from 2015 include newly notified cases.
    mc_mask = monthly["region_id"].isin(REPORTING_CHANGE_REGIONS) & (monthly["year_month"] >= REPORTING_CHANGE_START[:7])
    monthly["flags"] = np.where(mc_mask, "reporting_change_I03", "")
    issues.extend({"table": "monthly_counts", "record_id": f"{r}|{m}", "issue": "reporting_change_I03"} for r, m in monthly.loc[mc_mask, ["region_id", "year_month"]].itertuples(index=False))
    arf_region = arf["patient_id"].map(patients.set_index("patient_id")["region_id"])
    add_flag(arf, arf_region.isin(REPORTING_CHANGE_REGIONS) & (arf["onset_date"] >= REPORTING_CHANGE_START), "reporting_change_I03", "arf_episodes", "episode_id")

    # --- 8. PoCT runs: clinic-local time and date (group by local date, never by the UTC date).
    utc = pd.to_datetime(runs["analysis_datetime_utc"], utc=True)
    local = [ts.tz_convert(ZoneInfo(tz_by_clinic[c])) for ts, c in zip(utc, runs["clinic_name"])]
    runs["analysis_datetime_local"] = [ts.strftime("%Y-%m-%d %H:%M:%S%z") for ts in local]
    runs["analysis_date_local"] = [ts.strftime("%Y-%m-%d") for ts in local]
    add_flag(runs, [u.date() != loc.date() for u, loc in zip(utc, local)], "utc_date_differs_from_local_date", "gas_poct_runs", "run_id")

    # --- 9. HL7: drop byte-identical resent messages, then check every field against the CSV.
    hl7 = parse_hl7(DATA_DIR / "gas_poct_hl7_messages.txt")
    n_messages = len(hl7)
    resent = hl7.duplicated("raw_message", keep="first")
    issues.extend({"table": "gas_poct_hl7_messages", "record_id": m, "issue": "duplicate_resent_message_dropped"} for m in hl7.loc[resent, "message_control_id"])
    hl7 = hl7.loc[~resent].drop(columns="raw_message").reset_index(drop=True)
    assert hl7["message_control_id"].is_unique, "HL7 message IDs still repeat after removing identical copies"
    check = hl7.merge(runs, on="message_control_id", suffixes=("_hl7", "_csv"))
    assert len(check) == len(runs) == len(hl7), "HL7 and CSV runs do not line up one to one"
    for col in ("sample_id", "device_serial", "device_mac", "operator"):
        assert (check[f"{col}_hl7"] == check[f"{col}_csv"]).all(), f"HL7 and CSV disagree on {col}"
    assert (check["interpretation_hl7"].str.lower() == check["interpretation_csv"].str.lower()).all()
    hl7_utc = pd.to_datetime(hl7["analysis_datetime_utc"].str[:14], format="%Y%m%d%H%M%S").dt.tz_localize("UTC")
    hl7_clinic = hl7["message_control_id"].map(runs.set_index("message_control_id")["clinic_name"])
    hl7["analysis_date_local"] = [ts.tz_convert(ZoneInfo(tz_by_clinic[c])).strftime("%Y-%m-%d") for ts, c in zip(hl7_utc, hl7_clinic)]

    # --- 10. Community activity against its own history (no ranking or comparison between communities).
    counted = visits[visits["exclude_from_counts"] == "No"].copy()
    counted["year_month"] = counted["visit_date"].str[:7]
    months = pd.period_range("2023-01", PARTIAL_MONTH, freq="M").astype(str)
    grid = counted.groupby(["community_id", "year_month"]).size().unstack(fill_value=0).reindex(columns=months, fill_value=0)
    own_median = grid.drop(columns=PARTIAL_MONTH).median(axis=1)
    activity = grid.rename_axis(index="community_id", columns="year_month").stack().rename("visits").reset_index()
    activity["own_median_visits"] = activity["community_id"].map(own_median)
    activity["partial_month"] = np.where(activity["year_month"] == PARTIAL_MONTH, "Yes", "No")
    full = activity["partial_month"] == "No"
    activity["zero_visits"] = np.where(full & (activity["visits"] == 0), "Yes", "No")
    activity["below_half_own_median"] = np.where(full & (activity["visits"] < 0.5 * activity["own_median_visits"]), "Yes", "No")
    activity["small_count_suppress"] = np.where((activity["visits"] > 0) & (activity["visits"] < 5), "Yes", "No")

    # --- Write outputs.
    outputs = {
        "gas_visits": visits,
        "gas_tests": tests,
        "gas_treatment": treatment,
        "gas_outcomes": outcomes,
        "gas_poct_runs": runs,
        "gas_poct_hl7_parsed": hl7,
        "gas_participants": participants,
        "patients": patients,
        "arf_episodes": arf,
        "monthly_counts": monthly,
        "community_month_activity": activity,
        "issues": pd.DataFrame(issues, columns=["table", "record_id", "issue"]),
    }
    for name, df in outputs.items():
        df.to_csv(OUT_DIR / f"{name}.csv", index=False)
        print(f"wrote data/clean/{name}.csv: {len(df):,} rows")

    print(f"\nHL7 messages read: {n_messages:,}; identical resent copies dropped: {int(resent.sum())}; kept: {len(hl7):,}")
    print("\nIssues by table and type:")
    print(outputs["issues"].groupby(["table", "issue"]).size().to_string())


if __name__ == "__main__":
    main()
