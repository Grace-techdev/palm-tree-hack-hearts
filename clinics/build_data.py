"""Precompute trend-level clinic data for the Clinic Network app.

Reads the cleaned program tables and writes clinics/data.js (a single
window.CLINIC_DATA assignment, so the app also opens from disk).

Only aggregates leave this script: counts per clinic per window, with every
count under 5 replaced by -1 (shown as "<5"). No patient, visit or test
identifiers are written. The reason for a visit (skin sores, sore throat) and
the register outcomes (rheumatic fever, rheumatic heart disease, valve surgery)
leave only as counts per clinic, never per person.

Run from the repository root:  python3 clinics/build_data.py
"""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "clean"
OUT = Path(__file__).resolve().parent / "data.js"

SUPPRESS_BELOW = 5
BUSIER, QUIETER = 1.25, 0.75
MIN_GAP = 3
MONTHS = [f"{y}-{m:02d}" for y in (2023, 2024, 2025) for m in range(1, 13)]
MONTHS = MONTHS[:-1]  # December 2025 is a half month: left out of trends


def keep(df):
    return df[df["exclude_from_counts"] != "Yes"]


def main():
    communities = pd.read_csv(ROOT / "data" / "communities.csv")
    regions = pd.read_csv(ROOT / "data" / "regions.csv").set_index("region_id")
    visits = keep(pd.read_csv(CLEAN / "gas_visits.csv"))
    tests = keep(pd.read_csv(CLEAN / "gas_tests.csv"))
    treat = keep(pd.read_csv(CLEAN / "gas_treatment.csv"))

    visits = visits.assign(ym=visits["visit_date"].str[:7])[["visit_id", "community_id", "ym", "diagnosis"]]

    # Register outcomes, counted by the community the person lives in
    patients = pd.read_csv(CLEAN / "patients.csv")[["patient_id", "community_id"]]

    def register(path, date_col):
        df = pd.read_csv(path).merge(patients, on="patient_id")
        return df.assign(ym=df[date_col].str[:7])

    arf = register(CLEAN / "arf_episodes.csv", "onset_date")
    rhd = register(ROOT / "data" / "rhd_diagnoses.csv", "diagnosis_date")
    surgery = register(ROOT / "data" / "surgery.csv", "surgery_date")
    tests = tests.merge(visits, on="visit_id")
    treat = treat.merge(visits, on="visit_id")
    treat = treat[treat["treated_for_gas_skin_infection"] == "Yes"]

    def monthly(df):
        return df.groupby(["community_id", "ym"]).size()

    series = {
        "visits": monthly(visits),
        "tests": monthly(tests),
        "positives": monthly(tests[tests["final_result"] == "Strep A detected"]),
        "treated": monthly(treat),
        "same_day": monthly(treat[treat["days_to_treatment"] == 0]),
        "sores": monthly(visits[visits["diagnosis"] == "GAS impetigo"]),
        "throat": monthly(visits[visits["diagnosis"] == "GAS Pharyngitis"]),
        "arf": monthly(arf),
        "rhd": monthly(rhd),
        "surgery": monthly(surgery),
    }

    def hide(n):
        return int(n) if n >= SUPPRESS_BELOW else -1

    clinics = []
    program = communities[communities["in_gas_trial"] == "Yes"].sort_values("clinic_name")
    for row in program.itertuples():
        raw = {k: [int(s.get((row.community_id, ym), 0)) for ym in MONTHS] for k, s in series.items()}
        windows = {}
        for w in (1, 3):
            out = {k: [] for k in ("visits", "usual", "status", "ratio", "tests", "positives", "same_day_pct", "sores", "throat")}
            for i, ym in enumerate(MONTHS):
                if i < w - 1:
                    for k in out:
                        out[k].append(None)
                    continue

                def total(key, end):
                    return sum(raw[key][end - w + 1 : end + 1])

                v = total("visits", i)
                # same window in the other years (allows for the July-September dip)
                others = [j for j in range(w - 1, len(MONTHS)) if j != i and (j - i) % 12 == 0]
                usual = sum(total("visits", j) for j in others) / len(others) if others else 0
                if max(v, usual) < SUPPRESS_BELOW:
                    status, ratio = "small", None
                elif usual == 0:
                    status, ratio = "busier", None
                else:
                    ratio = round(v / usual, 2)
                    status = "busier" if ratio >= BUSIER else "quieter" if ratio <= QUIETER else "usual"
                    if abs(v - usual) < MIN_GAP:
                        status = "usual"  # a gap of one or two visits is noise, not a signal
                treated = total("treated", i)
                out["visits"].append(hide(v))
                out["usual"].append(hide(round(usual)))
                out["status"].append(status)
                out["ratio"].append(ratio)
                out["tests"].append(hide(total("tests", i)))
                out["positives"].append(hide(total("positives", i)))
                out["sores"].append(hide(total("sores", i)))
                out["throat"].append(hide(total("throat", i)))
                out["same_day_pct"].append(
                    round(100 * total("same_day", i) / treated) if treated >= SUPPRESS_BELOW else -1
                )
            windows[str(w)] = out
        # Heart outcomes are rare and slow, so they use the 12 months up to each month
        y12 = {
            k: [None if i < 11 else hide(sum(raw[k][i - 11 : i + 1])) for i in range(len(MONTHS))]
            for k in ("arf", "rhd", "surgery")
        }
        clinics.append(
            {
                "id": row.community_id,
                "clinic": row.clinic_name,
                "community": row.community_name,
                "region": row.region_id,
                "lat": row.lat,
                "lon": row.lon,
                "poct_start": row.poct_start_date if isinstance(row.poct_start_date, str) else None,
                "w": windows,
                "y12": y12,
            }
        )

    region_ids = sorted({c["region"] for c in clinics})
    data = {
        "months": MONTHS,
        "suppress_below": SUPPRESS_BELOW,
        "thresholds": {"busier": BUSIER, "quieter": QUIETER},
        "regions": [
            {"id": r, "name": regions.loc[r, "health_region"], "jurisdiction": regions.loc[r, "jurisdiction"]}
            for r in region_ids
        ],
        "clinics": clinics,
    }
    OUT.write_text("window.CLINIC_DATA = " + json.dumps(data, separators=(",", ":")) + ";\n")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(clinics)} clinics, {len(region_ids)} regions, {len(MONTHS)} months")


if __name__ == "__main__":
    main()
