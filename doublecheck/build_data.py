"""Build the aggregates Double Check replays.

Reads the cleaned Hack for Hearts synthetic dataset (Interfuze, CC BY-NC 4.0)
in ../data and writes src/data/program.json. Only counts leave this script:
per month for the whole program, and per month and analyser for device signals. No visit, test, participant or
sample identifiers are written. Every headline number is asserted against the
figures in docs/data-quality.md, so a change in the data fails loudly.

Run: python3 doublecheck/build_data.py   (from the repo root)
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CLEAN = DATA / "clean"
OUT = Path(__file__).resolve().parent / "src" / "data" / "program.json"

SMALL = 5  # counts under this are shown as "fewer than 5"


def month_of(s: pd.Series) -> pd.Series:
    return s.astype(str).str.slice(0, 7)


def main() -> None:
    communities = pd.read_csv(DATA / "communities.csv")
    runs = pd.read_csv(CLEAN / "gas_poct_runs.csv", dtype={"tube_id": str})
    tests = pd.read_csv(CLEAN / "gas_tests.csv")
    visits = pd.read_csv(CLEAN / "gas_visits.csv")
    hl7_parsed = pd.read_csv(CLEAN / "gas_poct_hl7_parsed.csv")

    clinic_region = dict(zip(communities.clinic_name, communities.region_id))

    # ---- 1. Machine vs record: raw HL7 messages vs the clinic CSV ----------
    raw = (DATA / "gas_poct_hl7_messages.txt").read_text()
    blocks = [b.strip() for b in raw.split("\n\n") if b.strip().startswith("MSH")]
    # The first block may carry the comment header; keep only from MSH.
    blocks = [b[b.index("MSH"):] for b in blocks]
    ids = [b.split("\n", 1)[0].split("|")[9] for b in blocks]
    counts = Counter(ids)
    dup_ids = {i for i, n in counts.items() if n > 1}
    identical = all(
        len({b for b, i in zip(blocks, ids) if i == d}) == 1 for d in dup_ids
    )
    n_messages = len(blocks)
    n_resent = n_messages - len(counts)
    assert n_messages == 6239, n_messages
    assert n_resent == 39 and identical, (n_resent, identical)
    assert len(counts) == len(runs) == 6200
    assert set(counts) == set(runs.message_control_id)
    # Field-by-field agreement of the parsed HL7 with the CSV.
    m = runs.merge(hl7_parsed, on="message_control_id", suffixes=("", "_hl7"))
    agree_fields = {
        "sample": (m.sample_id == m.sample_id_hl7).mean(),
        "device": (m.device_serial == m.device_serial_hl7).mean(),
        "operator": (m.operator == m.operator_hl7).mean(),
        "result": (m.interpretation == m.interpretation_hl7).mean(),
    }
    assert all(v == 1.0 for v in agree_fields.values()), agree_fields

    runs["month"] = month_of(runs.analysis_date_local)
    runs["region"] = runs.clinic_name.map(clinic_region)
    runs["utc_date"] = runs.analysis_datetime_utc.str.slice(0, 10)
    runs["utc_shift"] = runs.utc_date != runs.analysis_date_local
    runs["utc_month_shift"] = month_of(runs.utc_date) != runs.month
    runs["resent"] = runs.message_control_id.isin(dup_ids)
    assert runs.utc_shift.sum() == 716, runs.utc_shift.sum()
    assert runs.region.notna().all()

    # ---- 2. Analyser vs lab ------------------------------------------------
    poct = tests[tests.test_type == "PoCT"].copy()
    cult = poct[(poct.has_valid_poct_result == "Yes") & poct.lab_culture_result.notna()].copy()
    cult["poct_pos"] = cult.final_result == "Strep A detected"
    cult["lab_pos"] = cult.lab_culture_result == "Strep A detected"
    both_pos = int((cult.poct_pos & cult.lab_pos).sum())
    both_neg = int((~cult.poct_pos & ~cult.lab_pos).sum())
    p_pos_l_neg = int((cult.poct_pos & ~cult.lab_pos).sum())
    p_neg_l_pos = int((~cult.poct_pos & cult.lab_pos).sum())
    assert len(cult) == 1803, len(cult)
    assert (both_pos, both_neg, p_pos_l_neg, p_neg_l_pos) == (751, 995, 40, 17)

    # ---- 3. First run vs repeat -------------------------------------------
    first = runs[runs.run_sequence == 1]
    failed_first = first[first.interpretation.isin(["Invalid", "Indeterminate", "Aborted"])]
    repeats = runs[runs.run_sequence == 2]
    still_invalid = repeats[repeats.interpretation.isin(["Invalid", "Indeterminate", "Aborted"])]
    assert len(first) == 5922 and len(failed_first) == 278 and len(repeats) == 278
    assert len(still_invalid) == 30
    still_tests = poct[poct.has_valid_poct_result == "No"]
    assert (still_tests.sample_sent_to_lab == "Yes").all() and len(still_tests) == 30

    # C010 outage: visits after PoCT start with poct_available = No.
    vis = visits.merge(communities[["community_id", "poct_start_date", "region_id"]], on="community_id")
    after = vis[(vis.visit_date >= vis.poct_start_date) & (vis.poct_available == "No")]
    assert set(after.community_id) == {"C010"} and len(after) == 4, after.community_id.value_counts()
    outage_months = sorted(month_of(after.visit_date).unique())
    outage_region = after.region_id.iloc[0]
    outage_clinic = communities.set_index("community_id").loc["C010", "clinic_name"]

    # Map tests to month/region via their visit.
    poct = poct.merge(vis[["visit_id", "region_id", "visit_date"]], on="visit_id")
    poct["month"] = month_of(poct.visit_date)
    cult = cult.merge(vis[["visit_id", "region_id", "visit_date"]], on="visit_id")
    cult["month"] = month_of(cult.visit_date)
    still_tests = poct[poct.has_valid_poct_result == "No"]

    # ---- Months ----------------------------------------------------------
    months = [f"{y}-{mm:02d}" for y in (2023, 2024, 2025) for mm in range(1, 13)]
    months = [x for x in months if "2023-07" <= x <= "2025-12"]
    assert runs.month.min() >= "2023-07", runs.month.min()
    assert runs.month.max() <= "2025-12", runs.month.max()

    def per_month(df: pd.DataFrame) -> dict:
        return df.groupby("month").size().to_dict()

    c_runs = per_month(runs)
    c_resent = per_month(runs[runs.resent])
    c_fail = per_month(failed_first)
    c_still = per_month(still_invalid)
    c_shift = per_month(runs[runs.utc_shift])
    c_cult = per_month(cult)
    c_agree = per_month(cult[cult.poct_pos == cult.lab_pos])
    c_pl = per_month(cult[cult.poct_pos & ~cult.lab_pos])
    c_lp = per_month(cult[~cult.poct_pos & cult.lab_pos])

    # ---- Capsules: one per PoCT test, as counts per month and kind ---------
    # kind = analyser result (P detected, N not detected, X no valid result)
    #      + lab culture (P, N, - not cultured) + first run failed (0/1)
    #      + resent messages among its runs. No identifiers leave this script;
    # the browser draws that many capsules of each kind in a shuffled order.
    first_month = first.set_index("test_id").month
    resent_per_test = runs[runs.resent].groupby("test_id").size()
    cap = tests[tests.test_type == "PoCT"].copy()
    cap["month"] = cap.test_id.map(first_month)
    assert cap.month.notna().all() and len(cap) == 5922
    cap["res"] = "N"
    cap.loc[cap.final_result == "Strep A detected", "res"] = "P"
    cap.loc[cap.has_valid_poct_result == "No", "res"] = "X"
    cap["lab"] = cap.lab_culture_result.map({"Strep A detected": "P", "Strep A not detected": "N"}).fillna("-")
    cap["rep"] = (cap.first_run_failed == "Yes").astype(int)
    cap["ghost"] = cap.test_id.map(resent_per_test).fillna(0).astype(int)
    assert cap.rep.sum() == 278 and cap.ghost.sum() == 39 and (cap.res == "X").sum() == 30
    assert ((cap.res != "X") & (cap.lab != "-")).sum() == 1803
    assert ((cap.res == "P") & (cap.lab == "N")).sum() == 40 and ((cap.res == "N") & (cap.lab == "P")).sum() == 17
    combos = cap.groupby(["month", "res", "lab", "rep", "ghost"]).size()
    kinds: dict[str, list] = defaultdict(list)
    for (mo, res, lab, rep, ghost), n in combos.items():
        kinds[mo].append([res + lab, int(rep), int(ghost), int(n)])
    c_tests = per_month(cap)

    # ---- Analyser signal against its own history ---------------------------
    # For each analyser and month: failed first runs vs that analyser's own
    # rate over all its earlier months. Signal when this month is at least
    # double its own usual rate, with at least 3 failed runs and 6 months of
    # history. Never compared with other analysers.
    dev_month = first.assign(failed=first.interpretation.isin(["Invalid", "Indeterminate", "Aborted"]))
    g = dev_month.groupby(["device_serial", "month"]).agg(n=("failed", "size"), f=("failed", "sum")).reset_index()
    signals: dict[str, list] = defaultdict(list)
    for dev, d in g.sort_values("month").groupby("device_serial"):
        clinic = runs.loc[runs.device_serial == dev, "clinic_name"].iloc[0]
        cum_n = cum_f = 0
        hist = 0
        for row in d.itertuples():
            if hist >= 6 and cum_n > 0:
                usual = cum_f / cum_n
                rate = row.f / row.n
                if row.f >= 3 and rate >= 2 * max(usual, 0.01):
                    signals[row.month].append({
                        "device": dev,
                        "clinic": clinic,
                        "region": clinic_region[clinic],
                        "ratePct": round(rate * 100),
                        "usualPct": round(usual * 100, 1),
                        "historyMonths": hist,
                    })
            cum_n += row.n
            cum_f += row.f
            hist += 1

    month_rows = []
    for mo in months:
        month_rows.append({
            "month": mo,
            "partial": mo == "2025-12",
            "tests": int(c_tests.get(mo, 0)),
            "runs": int(c_runs.get(mo, 0)),
            "resent": int(c_resent.get(mo, 0)),
            "firstFailed": int(c_fail.get(mo, 0)),
            "stillInvalid": int(c_still.get(mo, 0)),
            "utcShift": int(c_shift.get(mo, 0)),
            "utcMonthShift": int(((runs.month == mo) & runs.utc_month_shift).sum()),
            "cultured": int(c_cult.get(mo, 0)),
            "labAgree": int(c_agree.get(mo, 0)),
            "poctPosLabNeg": int(c_pl.get(mo, 0)),
            "poctNegLabPos": int(c_lp.get(mo, 0)),
            "signals": signals.get(mo, []),
            "outage": mo in outage_months,
            "kinds": kinds.get(mo, []),
        })
    assert sum(m["tests"] for m in month_rows) == 5922
    assert sum(m["runs"] for m in month_rows) == 6200

    out = {
        "source": "Hack for Hearts synthetic dataset, Interfuze (CC BY-NC 4.0). Synthetic data only.",
        "smallCount": SMALL,
        "dataTo": str(visits.visit_date.max()),
        "months": month_rows,
        "totals": {
            "hl7Messages": n_messages,
            "runs": len(runs),
            "tests": len(cap),
            "resent": n_resent,
            "firstRuns": len(first),
            "firstFailed": len(failed_first),
            "stillInvalid": len(still_invalid),
            "stillInvalidSentToLab": int((still_tests.sample_sent_to_lab == "Yes").sum()),
            "utcShift": int(runs.utc_shift.sum()),
            "utcMonthShift": int(runs.utc_month_shift.sum()),
            "cultured": len(cult),
            "bothPos": both_pos,
            "bothNeg": both_neg,
            "poctPosLabNeg": p_pos_l_neg,
            "poctNegLabPos": p_neg_l_pos,
            "agreePct": round((both_pos + both_neg) / len(cult) * 100, 1),
            "analysers": int(runs.device_serial.nunique()),
            "signals": sum(len(v) for v in signals.values()),
        },
        "outage": {
            "community": "C010",
            "clinic": outage_clinic,
            "region": outage_region,
            "months": outage_months,
            "visits": len(after),
            "from": after.visit_date.min(),
            "to": after.visit_date.max(),
            "sentToLab": int(tests[tests.visit_id.isin(after.visit_id) & (tests.test_type == "Laboratory culture")].shape[0]),
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    t = out["totals"]
    print(json.dumps(t, indent=1))
    print("outage", out["outage"])
    print("signal months", {k: len(v) for k, v in sorted(signals.items())})
    for mo in month_rows:
        print(mo["month"], mo["tests"], mo["runs"], mo["resent"], mo["firstFailed"], mo["stillInvalid"],
              mo["cultured"], mo["poctPosLabNeg"], mo["poctNegLabPos"], len(mo["signals"]), mo["outage"])


if __name__ == "__main__":
    main()
