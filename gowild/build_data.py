"""Build the aggregate data file for the "Hours, Not Days" dashboard.

Reads the cleaned tables in data/clean/ (made by src/clean_data.py) plus
data/communities.csv and data/regions.csv, and writes gowild/site/data.js.

Only aggregates leave this script. Small cells are suppressed here, before
anything reaches the browser:
  * any count from 1 to 4 becomes the string "<5"
  * a share (for example positivity) is only given when both the numerator
    and the rest of the denominator are 5 or more, so a count under 5 cannot
    be worked back from it
  * a median is only given when it is based on 5 or more records

Data rules applied (see docs/data-quality.md):
  1. rows with exclude_from_counts = Yes are left out
  2. final_result is the result used (repeat result if there was a repeat)
  3. tests with no valid PoCT result after a repeat are left out of the
     positivity denominator
  4. December 2025 is a half month: flagged as partial
  5. time to result and time to treatment are kept as separate measures
"""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CLEAN = ROOT / "data" / "clean"
RAW = ROOT / "data"
OUT = Path(__file__).resolve().parent / "site" / "data.js"

POS = "Strep A detected"
PARTIAL_MONTH = "2025-12"
MIN_CELL = 5


def sup(n: int):
    """Suppress a count from 1 to 4."""
    n = int(n)
    if 0 < n < MIN_CELL:
        return "<5"
    return n


def share(num: int, den: int):
    """A whole-number percent, only when it cannot reveal a count under 5."""
    num, den = int(num), int(den)
    if num < MIN_CELL or (den - num) < MIN_CELL:
        return None
    return int(round(100.0 * num / den))


def parts(**counts: int) -> dict:
    """Counts that add up to a shown total. If any part is from 1 to 4, all
    parts are hidden (None): otherwise total minus the others would give the
    small part away (complementary suppression)."""
    if any(0 < int(n) < MIN_CELL for n in counts.values()):
        return {k: None for k in counts}
    return {k: int(n) for k, n in counts.items()}


def median(series: pd.Series, digits: int = 1):
    s = series.dropna()
    if len(s) < MIN_CELL:
        return None
    return round(float(s.median()), digits)


def load() -> pd.DataFrame:
    visits = pd.read_csv(CLEAN / "gas_visits.csv")
    tests = pd.read_csv(CLEAN / "gas_tests.csv")
    treat = pd.read_csv(CLEAN / "gas_treatment.csv")
    comms = pd.read_csv(RAW / "communities.csv")

    # Same-day duplicate visits: kept aside only to count them in the checks.
    excluded = tests[tests["exclude_from_counts"] == "Yes"].merge(
        visits[["visit_id", "community_id", "visit_date"]], on="visit_id"
    ).merge(comms[["community_id", "region_id"]], on="community_id")
    excluded["month"] = excluded["visit_date"].str[:7]

    visits = visits[visits["exclude_from_counts"] == "No"]
    tests = tests[tests["exclude_from_counts"] == "No"]
    treat = treat[treat["exclude_from_counts"] == "No"]

    t = tests.merge(
        visits[["visit_id", "community_id", "visit_date"]], on="visit_id", how="inner"
    ).merge(
        treat[["visit_id", "treatment_date", "days_to_treatment"]],
        on="visit_id",
        how="left",
    )
    t = t.merge(comms[["community_id", "region_id"]], on="community_id", how="left")
    t["month"] = t["visit_date"].str[:7]
    t["is_poct"] = t["test_type"] == "PoCT"
    # Rule 3: no valid PoCT result after a repeat -> out of the positivity denominator.
    t["valid"] = t["has_valid_poct_result"].fillna("Yes") != "No"
    t["pos"] = t["valid"] & (t["final_result"] == POS)
    t["treated"] = t["treatment_date"].notna()

    # Analyser runs: resent HL7 copies and UTC-vs-local date shifts per test.
    runs = pd.read_csv(CLEAN / "gas_poct_runs.csv", usecols=["test_id", "message_control_id", "analysis_datetime_utc", "analysis_date_local"])
    raw = (RAW / "gas_poct_hl7_messages.txt").read_text()
    blocks = [b[b.index("MSH"):] for b in raw.split("\n\n") if "MSH" in b]
    ids = pd.Series([b.split("\n", 1)[0].split("|")[9] for b in blocks])
    extra_copies = ids.value_counts() - 1
    extra_copies = extra_copies[extra_copies > 0]
    assert len(blocks) == 6239 and int(extra_copies.sum()) == 39, (len(blocks), extra_copies.sum())
    runs["resent"] = runs["message_control_id"].map(extra_copies).fillna(0).astype(int)
    runs["utc_shift"] = runs["analysis_datetime_utc"].str[:10] != runs["analysis_date_local"]
    per_test = runs.groupby("test_id").agg(n_resent=("resent", "sum"), n_utc_shift=("utc_shift", "sum"))
    t = t.merge(per_test, left_on="test_id", right_index=True, how="left")
    t[["n_resent", "n_utc_shift"]] = t[["n_resent", "n_utc_shift"]].fillna(0).astype(int)
    t["cultured"] = t["is_poct"] & (t["has_valid_poct_result"] == "Yes") & t["lab_culture_result"].notna()
    t["agree"] = t["cultured"] & ((t["final_result"] == POS) == (t["lab_culture_result"] == POS))
    return t, visits.merge(comms[["community_id", "region_id"]], on="community_id"), excluded


def checks(g: pd.DataFrame, vv: pd.DataFrame, ex: pd.DataFrame) -> dict:
    """What each headline number went through, for one scope and period.
    Counts under 5 are suppressed like every other count."""
    cultured = int(g["cultured"].sum())
    agree = int(g["agree"].sum())
    return {
        "dup_tests_removed": sup(len(ex)),
        "resent_merged": sup(int(g["n_resent"].sum())),
        "repeat_used": sup(int((g["first_run_failed"] == "Yes").sum())),
        "no_valid_excluded": sup(int((~g["valid"]).sum())),
        "cultured": sup(cultured),
        "agree_pct": share(agree, cultured),
        "utc_shift_runs": sup(int(g["n_utc_shift"].sum())),
        "outage_visits": sup(int(vv["flags"].fillna("").str.contains("poct_unavailable_after_start").sum())),
        "treated_later": sup(int((g["pos"] & g["treated"] & g["is_poct"] & (g["days_to_treatment"] >= 1)).sum())),
    }


def cell(g: pd.DataFrame, visits_n: int) -> dict:
    """All measures for one scope and one period, already suppressed."""
    poct = g[g["is_poct"]]
    lab = g[~g["is_poct"]]
    valid = g[g["valid"]]
    pos = g[g["pos"]]
    tp = pos[pos["treated"]]
    poct_tp = tp[tp["is_poct"]]
    lab_tp = tp[~tp["is_poct"]]

    def ttt(frame: pd.DataFrame) -> dict:
        d = frame["days_to_treatment"]
        n = len(frame)
        same = int((d == 0).sum())
        d12 = int(d.between(1, 2).sum())
        d3 = int((d >= 3).sum())
        return {
            "treated": sup(n),
            **parts(same_day=same, d1_2=d12, d3_plus=d3),
            # Fallback for charts when one of the three parts is small:
            # same day vs any later day.
            "two": parts(same_day=same, later=d12 + d3),
            "same_day_pct": share(same, n),
            "d1_2_pct": share(d12, n),
            "d3_plus_pct": share(d3, n),
            "median_days": median(d, 1),
        }

    # Visits and the valid-result denominator are used for rates only and are
    # not written out: visits minus tests, or tests minus valid, could reveal
    # a count under 5.
    return {
        "tests": sup(len(g)),
        **parts(poct=len(poct), lab=len(lab)),
        "positive": sup(len(pos)),
        "positivity": share(len(pos), len(valid)),
        **parts(pos_treated=len(tp), pos_untreated=len(pos) - len(tp)),
        "treated_pct": share(len(tp), len(pos)),
        "tat_poct_h": median(poct["result_turnaround_hours"], 1),
        "tat_lab_h": median(lab["result_turnaround_hours"], 0),
        "ttt_poct": ttt(poct_tp),
        "ttt_lab": ttt(lab_tp),
        "ttt_all": ttt(tp),
    }


def month_range(start: str, end: str) -> list[str]:
    return [p.strftime("%Y-%m") for p in pd.period_range(start, end, freq="M")]


def quarter_of(m: str) -> str:
    y, mm = m.split("-")
    return f"{y}-Q{(int(mm) - 1) // 3 + 1}"


WINDOWS = {
    # Read-out windows. Each recent window is set against the same months a
    # year earlier, because of the July-September seasonal dip.
    "last3": ("2025-09", "2025-11"),
    "last3_ly": ("2024-09", "2024-11"),
    "last12": ("2024-12", "2025-11"),
    "last12_ly": ("2023-12", "2024-11"),
}


def build():
    t, visits, excluded = load()
    # Same figures as docs/data-quality.md (and Double Check). The one known
    # difference: 1 analyser test sits on a same-day duplicate visit, so it is
    # left out here (rule 1): 5,921 analyser tests, where Double Check counts
    # every analyser test (5,922).
    assert len(t) == 11502 and int(t["is_poct"].sum()) == 5921 and len(excluded) == 7
    assert int(t["cultured"].sum()) == 1803 and int(t["agree"].sum()) == 751 + 995
    assert int((t["first_run_failed"] == "Yes").sum()) == 278 and int((~t["valid"]).sum()) == 30
    assert int(t["n_resent"].sum()) == 39 and int(t["n_utc_shift"].sum()) == 716
    comms = pd.read_csv(RAW / "communities.csv")
    regions = pd.read_csv(RAW / "regions.csv")
    visits["month"] = visits["visit_date"].str[:7]

    months = month_range(t["month"].min(), t["month"].max())
    quarters = sorted({quarter_of(m) for m in months})

    scopes: dict[str, dict] = {}

    def add_scope(key: str, tmask, vmask, label: str, kind: str, extra: dict):
        g = t[tmask]
        vv = visits[vmask]
        if kind == "all":
            ex = excluded
        elif kind == "region":
            ex = excluded[excluded["region_id"] == key]
        else:
            ex = excluded[excluded["community_id"] == key]
        vm = vv.groupby("month").size()
        vq = vv.groupby(vv["month"].map(quarter_of)).size()
        gm = {k: x for k, x in g.groupby("month")}
        gq = {k: x for k, x in g.groupby(g["month"].map(quarter_of))}
        empty = g.iloc[0:0]
        monthly = [cell(gm.get(m, empty), int(vm.get(m, 0))) | {"period": m} for m in months]
        quarterly = [cell(gq.get(q, empty), int(vq.get(q, 0))) | {"period": q} for q in quarters]
        windows = {}
        for wk, (a, b) in WINDOWS.items():
            wmask = (g["month"] >= a) & (g["month"] <= b)
            vmask_w = (vv["month"] >= a) & (vv["month"] <= b)
            exw = ex[(ex["month"] >= a) & (ex["month"] <= b)]
            windows[wk] = cell(g[wmask], int(vmask_w.sum())) | {"from": a, "to": b, "checks": checks(g[wmask], vv[vmask_w], exw)}
        own = {}
        # Before and after the analyser, each community against its own
        # months: rows before that community's start date vs from it on.
        starts = comms.set_index("community_id")["poct_start_date"].dropna().str[:7]
        g_start = g["community_id"].map(starts)
        v_start = vv["community_id"].map(starts)
        if g_start.notna().any():
            b_mask = g_start.notna() & (g["month"] < g_start)
            a_mask = g_start.notna() & (g["month"] >= g_start) & (g["month"] != PARTIAL_MONTH)
            vb = v_start.notna() & (vv["month"] < v_start)
            va = v_start.notna() & (vv["month"] >= v_start) & (vv["month"] != PARTIAL_MONTH)
            sm = extra.get("poct_start")
            own = {
                "before": cell(g[b_mask], int(vb.sum())) | {"from": months[0], "to": (pd.Period(sm[:7]) - 1).strftime("%Y-%m") if sm else None},
                "after": cell(g[a_mask], int(va.sum())) | {"from": sm[:7] if sm else None, "to": "2025-11"},
                "communities": int(g.loc[g_start.notna(), "community_id"].nunique()),
            }
        scopes[key] = {
            "key": key,
            "label": label,
            "kind": kind,
            **extra,
            "monthly": monthly,
            "quarterly": quarterly,
            "windows": windows,
            "own": own,
            "total": cell(g[g["month"] != PARTIAL_MONTH], int((vv["month"] != PARTIAL_MONTH).sum())),
        }

    all_t = pd.Series(True, index=t.index)
    all_v = pd.Series(True, index=visits.index)
    add_scope("ALL", all_t, all_v, "Whole program", "all", {})

    active_regions = sorted(t["region_id"].dropna().unique())
    for rid in active_regions:
        r = regions[regions["region_id"] == rid].iloc[0]
        starts = (
            comms[(comms["region_id"] == rid) & comms["poct_start_date"].notna()]
            [["community_id", "poct_start_date"]]
            .sort_values("poct_start_date")
            .to_dict("records")
        )
        add_scope(
            rid,
            t["region_id"] == rid,
            visits["region_id"] == rid,
            r["health_region"],
            "region",
            {"jurisdiction": r["jurisdiction"], "starts": starts},
        )

    active_comms = sorted(t["community_id"].unique())
    for cid in active_comms:
        c = comms[comms["community_id"] == cid].iloc[0]
        start = c["poct_start_date"] if isinstance(c["poct_start_date"], str) else None
        add_scope(
            cid,
            t["community_id"] == cid,
            visits["community_id"] == cid,
            c["community_name"],
            "community",
            {
                "clinic": c["clinic_name"],
                "region_id": c["region_id"],
                "poct_start": start,
            },
        )

    community_list = []
    for _, c in comms.iterrows():
        community_list.append(
            {
                "id": c["community_id"],
                "name": c["community_name"],
                "clinic": c["clinic_name"],
                "region_id": c["region_id"],
                "lat": float(c["lat"]),
                "lon": float(c["lon"]),
                "in_program": c["in_gas_trial"] == "Yes",
                "poct_start": c["poct_start_date"] if isinstance(c["poct_start_date"], str) else None,
                "has_data": c["community_id"] in scopes,
            }
        )
    region_list = [
        {
            "id": r["region_id"],
            "label": r["health_region"],
            "jurisdiction": r["jurisdiction"],
            "has_data": r["region_id"] in scopes,
        }
        for _, r in regions.iterrows()
    ]

    data = {
        "meta": {
            "title": "Hours, Not Days",
            "synthetic": True,
            "source": "Hack for Hearts synthetic dataset, Interfuze (CC BY-NC 4.0)",
            "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "first_month": months[0],
            "last_month": months[-1],
            "partial_month": PARTIAL_MONTH,
            "data_end": str(t["visit_date"].max()),
            "months": months,
            "quarters": quarters,
            "windows": WINDOWS,
            "min_cell": MIN_CELL,
        },
        "communities": community_list,
        "regions": region_list,
        "scopes": scopes,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, separators=(",", ":"), allow_nan=False)
    OUT.write_text(
        "// Generated by gowild/build_data.py from data/clean/. Aggregates only;\n"
        "// counts from 1 to 4 are already suppressed to \"<5\". Synthetic data.\n"
        f"window.HND_DATA = {payload};\n",
        encoding="utf-8",
    )
    allc = scopes["ALL"]["total"]
    print(f"Wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB), {len(scopes)} scopes")
    print(
        "Check (Jan 2023 - Nov 2025): tests", allc["tests"], "PoCT", allc["poct"], "lab", allc["lab"],
        "positivity", allc["positivity"], "PoCT TAT h", allc["tat_poct_h"], "lab TAT h", allc["tat_lab_h"],
    )
    print("PoCT treated positives:", allc["ttt_poct"])


if __name__ == "__main__":
    build()
