"""Build the dashboard's metrics from the synthetic Strep A program CSVs.

Run from the repo root:  python pipeline/build_metrics.py
Writes docs/data/metrics.js (a JS file, not JSON, so the page also opens
straight from disk with no web server).

Every number the dashboard shows is computed here or summed from these
monthly counts in the page, so it can be checked against the CSVs.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
# data/ next to this folder, or one level up (the team repo keeps it at the top)
DATA = next((d for d in (ROOT / "data", ROOT.parent / "data") if (d / "gas_visits.csv").exists()), ROOT / "data")
OUT = ROOT / "docs" / "data" / "metrics.js"

VALID = {"Strep A detected", "Strep A not detected"}
MIN_N_FOR_RATE = 5  # rates on fewer tests than this are not shown


def excluded_visits() -> set[str]:
    """Later visit of each same-day duplicate pair (8 visits), from the team's
    data-quality review (docs/data-quality.md, issue 2; data/clean/gas_visits.csv)."""
    f = DATA / "clean" / "gas_visits.csv"
    if not f.exists():
        return set()
    c = pd.read_csv(f, usecols=["visit_id", "exclude_from_counts"])
    return set(c.loc[c["exclude_from_counts"].eq("Yes"), "visit_id"])


def load():
    com = pd.read_csv(DATA / "communities.csv")
    reg = pd.read_csv(DATA / "regions.csv")
    v = pd.read_csv(DATA / "gas_visits.csv", parse_dates=["visit_date"])
    t = pd.read_csv(DATA / "gas_tests.csv")
    tr = pd.read_csv(DATA / "gas_treatment.csv")
    oc = pd.read_csv(DATA / "gas_outcomes.csv")
    drop = excluded_visits()
    v, t, tr, oc = (x[~x["visit_id"].isin(drop)] for x in (v, t, tr, oc))
    return com, reg, v, t, tr, oc, len(drop)


def final_result(t: pd.DataFrame) -> pd.Series:
    """Repeat result if there was one, else the first result.
    If the analyser never gave a valid result, fall back to lab culture."""
    res = t["result_2_if_repeat"].fillna(t["result_1"])
    no_valid = ~res.isin(VALID)
    res = res.where(~(no_valid & t["lab_culture_result"].notna()), t["lab_culture_result"])
    return res.where(res.isin(VALID), "No valid result")


CONTRADICTS = {"Moved to another community", "Not located at follow up"}


def build_rows(v, t, tr, oc) -> pd.DataFrame:
    t = t.copy()
    t["final"] = final_result(t)
    df = v.merge(t, on="visit_id", how="left").merge(
        tr[["visit_id", "treatment_administered", "days_to_treatment"]], on="visit_id", how="left"
    ).merge(oc[["visit_id", "follow_up_completed", "comments"]], on="visit_id", how="left")
    df["month"] = df["visit_date"].dt.strftime("%Y-%m")
    df["tested"] = df["test_id"].notna()
    df["poct"] = df["test_type"].eq("PoCT")
    df["lab"] = df["test_type"].eq("Laboratory culture")
    df["valid"] = df["final"].isin(VALID)
    df["pos"] = df["final"].eq("Strep A detected")
    df["pos_treated"] = df["pos"] & df["treatment_administered"].notna()
    df["pos_untreated"] = df["pos"] & df["treatment_administered"].isna()
    df["pos_days"] = df["days_to_treatment"].where(df["pos_treated"], 0).fillna(0)
    df["pos_same_day"] = df["pos_treated"] & df["days_to_treatment"].eq(0)
    df["pos_poct"] = df["pos"] & df["poct"]
    df["pos_poct_treated"] = df["pos_treated"] & df["poct"]
    df["pos_poct_days"] = df["pos_days"].where(df["poct"], 0)
    df["pos_lab"] = df["pos"] & df["lab"]
    df["pos_lab_treated"] = df["pos_treated"] & df["lab"]
    df["pos_lab_days"] = df["pos_days"].where(df["lab"], 0)
    df["no_result"] = df["tested"] & ~df["valid"]
    # Time to result and time to treatment are separate steps (docs/data-quality.md, issue 17).
    tat = df["result_turnaround_hours"]
    df["poct_tat_n"] = df["poct"] & tat.notna()
    df["poct_tat_min"] = (tat * 60).where(df["poct_tat_n"], 0).fillna(0)
    df["lab_tat_n"] = df["lab"] & tat.notna()
    df["lab_tat_h"] = tat.where(df["lab_tat_n"], 0).fillna(0)
    df["pos_poct_same_day"] = df["pos_poct_treated"] & df["days_to_treatment"].eq(0)
    # Lab positives treated before the culture result could have been back: treated on
    # symptoms (empirical treatment), so lab "days to treatment" is not a wait for a result.
    df["pos_lab_before_result"] = df["pos_lab_treated"] & (df["days_to_treatment"] * 24 < tat)
    # Follow-up marked done, and marked done although the comment says moved or not located (issue 16).
    df["fu_done"] = df["follow_up_completed"].eq("Yes")
    df["fu_done_contra"] = df["fu_done"] & df["comments"].isin(CONTRADICTS)
    df["fu_rows"] = df["follow_up_completed"].notna()
    return df


FIELDS = {
    "visits": ("visit_id", "size"),
    "tests": ("tested", "sum"),
    "poct": ("poct", "sum"),
    "lab": ("lab", "sum"),
    "valid": ("valid", "sum"),
    "pos": ("pos", "sum"),
    "pos_treated": ("pos_treated", "sum"),
    "pos_untreated": ("pos_untreated", "sum"),
    "pos_days": ("pos_days", "sum"),
    "pos_same_day": ("pos_same_day", "sum"),
    "pos_poct": ("pos_poct", "sum"),
    "pos_poct_treated": ("pos_poct_treated", "sum"),
    "pos_poct_days": ("pos_poct_days", "sum"),
    "pos_lab": ("pos_lab", "sum"),
    "pos_lab_treated": ("pos_lab_treated", "sum"),
    "pos_lab_days": ("pos_lab_days", "sum"),
    "no_result": ("no_result", "sum"),
    "poct_tat_n": ("poct_tat_n", "sum"),
    "poct_tat_min": ("poct_tat_min", "sum"),
    "lab_tat_n": ("lab_tat_n", "sum"),
    "lab_tat_h": ("lab_tat_h", "sum"),
    "pos_poct_same_day": ("pos_poct_same_day", "sum"),
    "pos_lab_before_result": ("pos_lab_before_result", "sum"),
    "fu_rows": ("fu_rows", "sum"),
    "fu_done": ("fu_done", "sum"),
    "fu_done_contra": ("fu_done_contra", "sum"),
}


def monthly(df: pd.DataFrame, months: list[str]) -> dict:
    g = df.groupby("month").agg(**FIELDS).reindex(months, fill_value=0)
    return {k: [int(round(x)) for x in g[k].tolist()] for k in FIELDS}


def main() -> int:
    com, reg, v, t, tr, oc, n_excluded = load()
    df = build_rows(v, t, tr, oc)

    first, last = df["visit_date"].min(), df["visit_date"].max()
    months = pd.period_range(first, last, freq="M").strftime("%Y-%m").tolist()
    month_end = (last.to_period("M").end_time.normalize())
    partial_last = bool(last < month_end)

    prog = com[com["community_id"].isin(df["community_id"].unique())].merge(
        reg[["region_id", "health_region", "jurisdiction"]], on="region_id"
    )
    areas = [{
        "id": "ALL", "kind": "all", "name": "All program communities",
        "n_communities": int(len(prog)), "poct_starts": sorted(prog["poct_start_date"].dropna().tolist()),
        "m": monthly(df, months),
    }]
    for (rid, rname, jur), grp in prog.groupby(["region_id", "health_region", "jurisdiction"]):
        ids = grp["community_id"].tolist()
        areas.append({
            "id": rid, "kind": "region", "name": rname, "jurisdiction": jur,
            "n_communities": len(ids), "poct_starts": sorted(grp["poct_start_date"].dropna().tolist()),
            "m": monthly(df[df["community_id"].isin(ids)], months),
        })
    for _, c in prog.sort_values(["region_id", "community_name"]).iterrows():
        areas.append({
            "id": c["community_id"], "kind": "community", "name": c["community_name"],
            "clinic": c["clinic_name"], "region_id": c["region_id"], "region": c["health_region"],
            "remoteness": c["remoteness"], "population": int(c["population"]),
            "poct_start": None if pd.isna(c["poct_start_date"]) else c["poct_start_date"],
            "m": monthly(df[df["community_id"] == c["community_id"]], months),
        })

    out = {
        "generated_from": "Hack for Hearts synthetic dataset, Interfuze (CC BY-NC 4.0)",
        "months": months,
        "data_from": first.strftime("%Y-%m-%d"),
        "data_through": last.strftime("%Y-%m-%d"),
        "last_month_partial": partial_last,
        "min_n_for_rate": MIN_N_FOR_RATE,
        "excluded_duplicate_visits": n_excluded,
        "areas": areas,
    }

    # Self-check: community totals add up to the all-areas totals.
    tot = {k: sum(a["m"][k][i] for a in areas if a["kind"] == "community" for i in range(len(months))) for k in FIELDS}
    for k in FIELDS:
        assert tot[k] == sum(areas[0]["m"][k]), f"community totals do not add up for {k}"
    assert sum(areas[0]["m"]["visits"]) == len(v)
    assert sum(areas[0]["m"]["tests"]) == len(t)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("// Generated by pipeline/build_metrics.py. Do not edit by hand.\nwindow.METRICS = "
                   + json.dumps(out, separators=(",", ":")) + ";\n", encoding="utf-8")
    a = areas[0]["m"]
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(areas)} areas x {len(months)} months "
          f"({months[0]} to {months[-1]}, last month partial={partial_last})")
    print(f"  visits={sum(a['visits'])} tests={sum(a['tests'])} valid={sum(a['valid'])} "
          f"positive={sum(a['pos'])} no_valid_result={sum(a['no_result'])} "
          f"excluded_duplicate_visits={n_excluded}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
