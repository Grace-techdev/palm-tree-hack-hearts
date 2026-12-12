"""Precompute the State view and the follow-up list for the Clinic Network app.

Reads the same cleaned tables as build_data.py (rows with
exclude_from_counts = Yes are left out) and writes clinics/state.js:

- regions: tests and Strep A positives per region per month (whole program),
  with every count under 5 replaced by -1.
- followup: per clinic, each positive test that was not treated at the same
  visit: [visit date, participant id, treatment date or ""]. This is the
  clinic's own list of people to follow up. The app shows it only to that
  clinic and never shares it with the region.

Run from the repository root:  python3 clinics/build_state.py
"""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "clean"
OUT = Path(__file__).resolve().parent / "state.js"
SUPPRESS_BELOW = 5
MONTHS = [f"{y}-{m:02d}" for y in (2023, 2024, 2025) for m in range(1, 13)][:-1]  # as build_data.py


def keep(df):
    return df[df["exclude_from_counts"] != "Yes"]


def main():
    communities = pd.read_csv(ROOT / "data" / "communities.csv")
    program = communities[communities["in_gas_trial"] == "Yes"][["community_id", "region_id"]]
    visits = keep(pd.read_csv(CLEAN / "gas_visits.csv"))[["visit_id", "participant_id", "community_id", "visit_date"]]
    tests = keep(pd.read_csv(CLEAN / "gas_tests.csv")).merge(visits, on="visit_id").merge(program, on="community_id")
    tests = tests.assign(ym=tests["visit_date"].str[:7])

    def hide(n):
        return int(n) if n >= SUPPRESS_BELOW else -1

    def by_region(df):
        s = df.groupby(["region_id", "ym"]).size()
        return {r: [hide(s.get((r, ym), 0)) for ym in MONTHS] for r in sorted(program["region_id"].unique())}

    pos = tests[tests["final_result"] == "Strep A detected"]
    t, p = by_region(tests), by_region(pos)
    regions = {r: {"tests": t[r], "positives": p[r]} for r in t}

    treat = keep(pd.read_csv(CLEAN / "gas_treatment.csv"))
    treat = treat[treat["treated_for_gas_skin_infection"] == "Yes"][["visit_id", "treatment_date", "days_to_treatment"]]
    pos = pos.drop_duplicates("visit_id").merge(treat.drop_duplicates("visit_id"), on="visit_id", how="left")
    waiting = pos[pos["days_to_treatment"] != 0].sort_values("visit_date")
    followup = {}
    for row in waiting.itertuples():
        followup.setdefault(row.community_id, []).append(
            [row.visit_date, row.participant_id, row.treatment_date if isinstance(row.treatment_date, str) else ""]
        )

    data = {"regions": regions, "followup": followup}
    OUT.write_text("window.CLINIC_STATE = " + json.dumps(data, separators=(",", ":")) + ";\n")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(regions)} regions, {sum(map(len, followup.values()))} positives not treated at the visit")


if __name__ == "__main__":
    main()
