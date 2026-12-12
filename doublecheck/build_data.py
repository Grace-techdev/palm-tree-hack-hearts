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

    # ---- Signals: things that may need a person this month ----------------
    # Each one is judged only against that clinic's or analyser's own history,
    # then double checked (two checks) to tell a real change from an artefact.
    com = communities.set_index("community_id")
    clinic_comm = dict(zip(communities.clinic_name, communities.community_id))

    def where(cid: str) -> dict:
        return {"community": cid, "clinic": com.loc[cid, "clinic_name"], "region": com.loc[cid, "region_id"]}

    sig: dict[str, list] = defaultdict(list)

    # 1. Treatment gap: analyser positives treated a day or more after the visit.
    vok = visits[visits.exclude_from_counts != "Yes"].copy()
    vok["month"] = month_of(vok.visit_date)
    tok = tests[tests.exclude_from_counts != "Yes"].merge(vok[["visit_id", "community_id", "month"]], on="visit_id")
    treat = pd.read_csv(CLEAN / "gas_treatment.csv")
    pp = tok[(tok.test_type == "PoCT") & (tok.final_result == "Strep A detected")].merge(
        treat[["visit_id", "days_to_treatment", "treatment_date"]], on="visit_id", how="left")
    pp = pp[pp.treatment_date.notna()].copy()
    pp["late"] = pp.days_to_treatment >= 1
    assert len(pp) == 2337 and int(pp.late.sum()) == 673, (len(pp), pp.late.sum())
    assert pp.result_turnaround_hours.max() <= 1.5
    g2 = pp.groupby(["community_id", "month"]).agg(
        n=("late", "size"), late=("late", "sum"), tat=("result_turnaround_hours", "median")).reset_index()
    tot = pp.groupby("community_id").agg(N=("late", "size"), L=("late", "sum"))
    for r in g2.itertuples():
        N, L = int(tot.loc[r.community_id, "N"]), int(tot.loc[r.community_id, "L"])
        if r.n >= 6 and r.late >= 5 and N - r.n >= 20:
            usual = (L - r.late) / (N - r.n)
            share = r.late / r.n
            if share >= 1.6 * usual:
                sig[r.month].append({
                    **where(r.community_id), "kind": "treatment", "real": True,
                    "title": "Treatment is waiting a day or more",
                    "why": f"About {round(share * 100)}% of analyser positives treated this month waited one or two days. This clinic's own usual in other months is about {round(usual * 100)}%.",
                    "checks": [
                        {"q": "Was the result slow?", "a": f"No. Results were back in about {r.tat:.1f} hours, on the visit day.", "ok": True},
                        {"q": "A date artefact?", "a": "No. Visit and treatment dates are both the clinic's local day.", "ok": True},
                    ],
                    "verdict": "The result is fast. The wait is in the treatment step.",
                    "action": "Ask the clinic whether same-day treatment is getting stuck: BPG stock, staff on hand, or people leaving before the result.",
                    "short": "Ask about same-day treatment",
                    "source": "gas_tests.csv PoCT positives, gas_treatment.csv days_to_treatment",
                })

    # 2. Testing went quiet: visits well below the clinic's own usual.
    actv = pd.read_csv(CLEAN / "community_month_activity.csv")
    av = {(r.community_id, r.year_month): int(r.visits) for r in actv.itertuples()}
    runs_cm = runs.assign(cid=runs.clinic_name.map(clinic_comm)).groupby(["cid", "month"]).size().to_dict()

    def shift(mo: str, k: int) -> str:
        return str(pd.Period(mo, freq="M") + k)

    def level(x: float) -> str:
        if x == 0:
            return "no visits at all"
        return "about a tenth of" if x <= 0.15 else "about a quarter of" if x <= 0.29 else "about a third of"

    for r in actv.itertuples():
        mo, cid, med = r.year_month, r.community_id, float(r.own_median_visits)
        if not ("2023-07" <= mo <= "2025-11") or med < 3 or r.visits > 0.4 * med:
            continue
        prev = av.get((cid, shift(mo, -1)))
        persisting = prev is not None and prev <= 0.5 * med
        if not (med >= 8 or persisting):
            continue
        ly = av.get((cid, shift(mo, -12)))
        seasonal = ly is not None and ly <= 0.5 * med
        start = com.loc[cid, "poct_start_date"]
        has_analyser = isinstance(start, str) and start[:7] <= mo
        n_runs = int(runs_cm.get((cid, mo), 0))
        feed_fault = has_analyser and r.visits >= 5 and n_runs == 0
        ratio = r.visits / med
        usual_txt = f"about {round(med)} visits a month" if med >= 5 else "a small number of visits a month"
        if ly is None:
            season = {"q": "Is it the season?", "a": "No earlier year to compare with, so it is judged against its own monthly usual.", "ok": True}
        elif seasonal:
            season = {"q": "Is it the season?", "a": "Yes. The same month last year was just as low: this is the clinic's own seasonal dip.", "ok": False}
        else:
            season = {"q": "Is it the season?", "a": f"No. The same month last year was at about {min(200, round(ly / med * 100))}% of its usual.", "ok": True}
        if not has_analyser:
            feed = {"q": "Did the feed stop?", "a": "No analyser feed here: swabs go to the lab. The visit record itself is low.", "ok": True}
        elif feed_fault:
            feed = {"q": "Did the feed stop?", "a": "Yes. Visits were recorded but no analyser messages arrived: check the connection first.", "ok": False}
        else:
            feed = {"q": "Did the feed stop?", "a": "No. Clinic visits and analyser messages fell together, so both records agree.", "ok": True}
        real = not seasonal and not feed_fault
        lvl = level(ratio)
        sig[mo].append({
            **where(cid), "kind": "quiet", "real": real,
            "title": "Testing went quiet",
            "why": (f"This clinic recorded {lvl} this month" if r.visits == 0 else f"This clinic recorded {lvl} its own usual visits this month")
                   + f"{', for a second month or more' if persisting else ''}. Its own usual is {usual_txt}.",
            "checks": [season, feed],
            "verdict": "Not the season and not the feed. Fewer people were seen." if real
                       else ("A seasonal dip the clinic has every year." if seasonal else "Looks like a feed problem, not a drop in care."),
            "action": "Call the clinic: testing is well below its own usual for this time of year. Staffing, access or the analyser?" if real
                      else ("No action: the clinic's own seasonal dip." if seasonal else "Ask IT to check the analyser connection."),
            "short": "Call the clinic about the quiet month" if real else "Checked: seasonal dip",
            "source": "gas_visits.csv visits per clinic per month, HL7 messages per clinic",
        })

    # 3. Analyser trouble: more failed first runs than this analyser's own usual.
    for mo, items in signals.items():
        for s_ in items:
            sig[mo].append({
                "community": clinic_comm[s_["clinic"]], "clinic": s_["clinic"], "region": s_["region"],
                "kind": "analyser", "real": True,
                "title": "More failed runs than this analyser's usual",
                "why": f"About {s_['ratePct']}% of first runs on this analyser gave no valid result this month. Its own usual over the {s_['historyMonths']} months before is about {round(s_['usualPct'])}%.",
                "checks": [
                    {"q": "Counted twice?", "a": "No. Resent messages are merged and repeats are not counted as new failures.", "ok": True},
                    {"q": "Too few runs to tell?", "a": f"No. Enough runs this month, against {s_['historyMonths']} months of its own history.", "ok": True},
                ],
                "verdict": "A device or cartridge signal, not a community one.",
                "action": "Book an analyser check: cartridge lot, storage and maintenance.",
                "short": "Book an analyser check",
                "source": "gas_poct_runs.csv first runs per analyser per month",
            })

    # 4. PoCT gap: the analyser was not available after its start date.
    for mo in outage_months:
        sig[mo].append({
            **where("C010"), "kind": "poctgap", "real": True,
            "title": "The analyser was not available",
            "why": "Some visits in late March and early April 2025 are recorded as \"PoCT not available\", though this clinic's analyser has been running since 2023.",
            "checks": [
                {"q": "Before the analyser arrived?", "a": "No. This clinic's analyser started in September 2023.", "ok": True},
                {"q": "Were tests lost?", "a": "No. The eligible samples went to lab culture instead.", "ok": True},
            ],
            "verdict": "A short analyser outage. Nobody missed a test.",
            "action": "No action needed: tests went to the lab while the analyser was down. Mention it in the report.",
            "short": "Mention the outage in the report",
            "source": "gas_visits.csv poct_available after poct_start_date",
        })
    assert com.loc["C010", "poct_start_date"][:7] == "2023-09"
    order = {"treatment": 0, "quiet": 1, "analyser": 2, "poctgap": 3}
    for mo in sig:
        sig[mo].sort(key=lambda x: (not x["real"], order[x["kind"]], x["community"]))
        for i, x in enumerate(sig[mo]):
            x["id"] = f"{x['kind']}-{x['community']}"

    # Program numbers per month, by the same rules as the dashboard:
    # duplicates left out, no-valid-result tests out of the positivity denominator.
    t_all = tok.groupby("month").size().to_dict()
    validt = tok[tok.has_valid_poct_result != "No"]
    t_valid = validt.groupby("month").size().to_dict()
    t_pos = validt[validt.final_result == "Strep A detected"].groupby("month").size().to_dict()
    dup_vis = visits[visits.exclude_from_counts == "Yes"].assign(month=lambda d: month_of(d.visit_date)).groupby("month").size().to_dict()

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
            "signals": sig.get(mo, []),
            "allTests": int(t_all.get(mo, 0)),
            "positivityPct": round(t_pos.get(mo, 0) / t_valid[mo] * 100) if t_valid.get(mo, 0) >= 5 else None,
            "duplicateVisits": int(dup_vis.get(mo, 0)),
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
            "signals": sum(1 for v in sig.values() for x in v if x["real"]),
            "artefacts": sum(1 for v in sig.values() for x in v if not x["real"]),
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
    for mo in month_rows:
        print(mo["month"], mo["tests"], mo["allTests"], mo["positivityPct"],
              [(x["kind"], x["community"], "real" if x["real"] else "artefact") for x in mo["signals"]])


if __name__ == "__main__":
    main()
