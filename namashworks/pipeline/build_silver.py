"""Silver: did point-of-care testing (or a modelled program) make a difference,
and which data should not be trusted?

Run from the repo root:  python pipeline/build_silver.py
Writes docs/data/silver.js. Reads the CSVs and parses the raw HL7 file itself.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parent.parent
# data/ next to this folder, or one level up (the team repo keeps it at the top)
DATA = next((d for d in (ROOT / "data", ROOT.parent / "data") if (d / "gas_visits.csv").exists()), ROOT / "data")
OUT = ROOT / "docs" / "data" / "silver.js"
TZ = {"NT": "Australia/Darwin", "WA": "Australia/Perth", "QLD": "Australia/Brisbane",
      "SA": "Australia/Adelaide", "NSW": "Australia/Sydney"}
VALID = {"Strep A detected", "Strep A not detected"}


def rd(x, n=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), n)


def rate_ratio_ci(a, pa, b, pb):
    """Rate ratio of (a events / pa) over (b events / pb) with a 95% CI (log method)."""
    if a == 0 or b == 0:
        return None
    rr = (a / pa) / (b / pb)
    se = math.sqrt(1 / a + 1 / b)
    return {"rr": rd(rr, 3), "lo": rd(math.exp(math.log(rr) - 1.96 * se), 3), "hi": rd(math.exp(math.log(rr) + 1.96 * se), 3)}


def wilson(k, n):
    if n == 0:
        return None
    lo, hi = stats.binomtest(k, n).proportion_ci(method="wilson")
    return {"p": rd(100 * k / n, 1), "lo": rd(100 * lo, 1), "hi": rd(100 * hi, 1), "k": int(k), "n": int(n)}


# ---------------------------------------------------------------- load
com = pd.read_csv(DATA / "communities.csv", parse_dates=["poct_start_date"])
reg = pd.read_csv(DATA / "regions.csv")
v = pd.read_csv(DATA / "gas_visits.csv", parse_dates=["visit_date"])
t = pd.read_csv(DATA / "gas_tests.csv")
tr = pd.read_csv(DATA / "gas_treatment.csv")
runs = pd.read_csv(DATA / "gas_poct_runs.csv")
pt = pd.read_csv(DATA / "patients.csv", parse_dates=["register_entry_date"])
arf = pd.read_csv(DATA / "arf_episodes.csv", parse_dates=["onset_date"])
pop = pd.read_csv(DATA / "population.csv")
ini = pd.read_csv(DATA / "initiatives.csv", parse_dates=["start_date", "end_date"])
adh = pd.read_csv(DATA / "adherence_summary.csv")
mc = pd.read_csv(DATA / "monthly_counts.csv")

# Leave out the later visit of each same-day duplicate pair (8 visits; docs/data-quality.md, issue 2).
_clean = DATA / "clean" / "gas_visits.csv"
if _clean.exists():
    _cv = pd.read_csv(_clean, usecols=["visit_id", "exclude_from_counts"])
    _drop = set(_cv.loc[_cv["exclude_from_counts"].eq("Yes"), "visit_id"])
    v, t, tr = (x[~x["visit_id"].isin(_drop)] for x in (v, t, tr))

END = v["visit_date"].max()                       # 2025-12-15
LAST_FULL = (END.to_period("M") - 1)              # last complete month
prog = com[com["community_id"].isin(v["community_id"].unique())].copy()
poct_ids = prog[prog["poct_start_date"].notna()]["community_id"].tolist()
ctrl_ids = prog[prog["poct_start_date"].isna()]["community_id"].tolist()
name = dict(zip(com["community_id"], com["community_name"]))
clinic_to_c = dict(zip(com["clinic_name"], com["community_id"]))

t["final"] = t["result_2_if_repeat"].fillna(t["result_1"])
bad = ~t["final"].isin(VALID)
t.loc[bad, "final"] = t.loc[bad, "lab_culture_result"]
d = v.merge(t, on="visit_id").merge(tr[["visit_id", "treatment_administered", "days_to_treatment"]], on="visit_id")
d["m"] = d["visit_date"].dt.to_period("M")
pos = d[d["final"] == "Strep A detected"].copy()
pos["treated"] = pos["treatment_administered"].notna()
pos["same"] = pos["treated"] & pos["days_to_treatment"].eq(0)
pos["days"] = pos["days_to_treatment"].where(pos["treated"])


def summ(x: pd.DataFrame) -> dict:
    tt = x[x["treated"]]
    return {"pos": int(len(x)), "treated": int(len(tt)),
            "avg_days": rd(tt["days"].mean(), 2) if len(tt) else None,
            "same_pct": rd(100 * tt["same"].mean(), 1) if len(tt) else None,
            "treated_pct": rd(100 * x["treated"].mean(), 1) if len(x) else None}


# ---------------------------------------------------------------- A. time to treatment, before vs after
starts = prog.set_index("community_id")["poct_start_date"]
per_c = []
ctrl = pos[pos["community_id"].isin(ctrl_ids)]
ctrl_before_all, ctrl_after_all = [], []
for c in poct_ids:
    s = starts[c]
    x = pos[pos["community_id"] == c]
    b, a = x[x["visit_date"] < s], x[x["visit_date"] >= s]
    cb, ca = ctrl[ctrl["visit_date"] < s], ctrl[ctrl["visit_date"] >= s]
    per_c.append({"id": c, "name": name[c], "start": s.strftime("%Y-%m-%d"), "before": summ(b), "after": summ(a)})
    # comparison communities over the same calendar windows, weighted by this community's own positives
    if len(b) and len(a):
        ctrl_before_all.append((cb, len(b)))
        ctrl_after_all.append((ca, len(a)))

pb = pos[pos["community_id"].isin(poct_ids)].merge(starts.rename("s"), left_on="community_id", right_index=True)
pooled_before = summ(pb[pb["visit_date"] < pb["s"]])
pooled_after = summ(pb[pb["visit_date"] >= pb["s"]])


def weighted_ctrl(pairs):
    num = den = sn = sd = 0.0
    for cx, w in pairs:
        tt = cx[cx["treated"]]
        if len(tt):
            num += w * tt["days"].mean(); den += w
            sn += w * tt["same"].mean() * 100; sd += w
    return {"avg_days": rd(num / den, 2), "same_pct": rd(sn / sd, 1)}


ctrl_b, ctrl_a = weighted_ctrl(ctrl_before_all), weighted_ctrl(ctrl_after_all)

# event study: months since start, -12..+12
ctrl_m = ctrl[ctrl["treated"]].groupby("m").agg(days=("days", "sum"), n=("days", "size"), same=("same", "sum"))
ev = []
for k in range(-12, 13):
    pn = pd_ = ps = cn = cd = cs = 0
    for c in poct_ids:
        mm = starts[c].to_period("M") + k
        if mm > LAST_FULL:
            continue
        x = pos[(pos["community_id"] == c) & (pos["m"] == mm) & pos["treated"]]
        pn += len(x); pd_ += x["days"].sum(); ps += x["same"].sum()
        if mm in ctrl_m.index:
            r = ctrl_m.loc[mm]; cn += r["n"]; cd += r["days"]; cs += r["same"]
    ev.append({"k": k, "n": int(pn), "avg_days": rd(pd_ / pn, 2) if pn else None, "same_pct": rd(100 * ps / pn, 1) if pn else None,
               "ctrl_n": int(cn), "ctrl_avg_days": rd(cd / cn, 2) if cn else None, "ctrl_same_pct": rd(100 * cs / cn, 1) if cn else None})

# mean-difference CI for pooled days (Welch)
bd = pb[(pb["visit_date"] < pb["s"]) & pb["treated"]]["days"]
ad = pb[(pb["visit_date"] >= pb["s"]) & pb["treated"]]["days"]
diff = ad.mean() - bd.mean()
se = math.sqrt(ad.var() / len(ad) + bd.var() / len(bd))
days_diff = {"diff": rd(diff, 2), "lo": rd(diff - 1.96 * se, 2), "hi": rd(diff + 1.96 * se, 2)}

# ---------------------------------------------------------------- B. ARF, 12 months before vs 12 months after
arf = arf.merge(pt[["patient_id", "community_id", "region_id"]], on="patient_id")
cpop = prog.set_index("community_id")["population"]
eligible = [c for c in poct_ids if starts[c] + pd.DateOffset(months=12) <= pd.Timestamp("2025-12-31")]
A = {"before": 0, "after": 0, "c_before": 0, "c_after": 0, "pop_years": 0, "c_pop_years": 0}
arf_rows = []
for c in eligible:
    s = starts[c]
    w0, w1 = s - pd.DateOffset(months=12), s + pd.DateOffset(months=12)
    x = arf[arf["community_id"] == c]
    b = int(((x["onset_date"] >= w0) & (x["onset_date"] < s)).sum())
    a = int(((x["onset_date"] >= s) & (x["onset_date"] < w1)).sum())
    cx = arf[arf["community_id"].isin(ctrl_ids)]
    cb = int(((cx["onset_date"] >= w0) & (cx["onset_date"] < s)).sum())
    ca = int(((cx["onset_date"] >= s) & (cx["onset_date"] < w1)).sum())
    A["before"] += b; A["after"] += a; A["c_before"] += cb; A["c_after"] += ca
    A["pop_years"] += int(cpop[c]); A["c_pop_years"] += int(cpop[ctrl_ids].sum())
    arf_rows.append({"id": c, "name": name[c], "start": s.strftime("%Y-%m-%d"), "before": b, "after": a})
# The comparison communities' windows overlap (one window per PoCT community), so their summed
# counts reuse the same episodes. Use the average window for the confidence interval.
A["c_before"] = round(A["c_before"] / len(eligible)); A["c_after"] = round(A["c_after"] / len(eligible))
rr_poct = rate_ratio_ci(A["after"], 1, A["before"], 1)
rr_ctrl = rate_ratio_ci(A["c_after"], 1, A["c_before"], 1)
# ratio of rate ratios (difference-in-differences on the log scale)
rrr = None
if all(A[k] for k in ["before", "after", "c_before", "c_after"]):
    l = math.log((A["after"] / A["before"]) / (A["c_after"] / A["c_before"]))
    s_ = math.sqrt(sum(1 / A[k] for k in ["before", "after", "c_before", "c_after"]))
    rrr = {"rr": rd(math.exp(l), 3), "lo": rd(math.exp(l - 1.96 * s_), 3), "hi": rd(math.exp(l + 1.96 * s_), 3)}
linked = arf[arf["preceding_gas_visit_id"].notna()]
arf_23_25 = arf[(arf["onset_date"] >= "2023-01-01") & arf["community_id"].isin(prog["community_id"])]
arf_block = {
    "communities": len(eligible), "excluded_late_start": len(poct_ids) - len(eligible),
    "before": A["before"], "after": A["after"], "ctrl_before": A["c_before"], "ctrl_after": A["c_after"],
    "rate_per_1k_before": rd(1000 * A["before"] / A["pop_years"], 2), "rate_per_1k_after": rd(1000 * A["after"] / A["pop_years"], 2),
    "rr_poct": rr_poct, "rr_ctrl": rr_ctrl, "rrr": rrr,
    "linked_to_program_visit": int(len(linked)), "arf_in_program_communities_2023_25": int(len(arf_23_25)),
    "rows": arf_rows,
}

# ---------------------------------------------------------------- C. modelled programs (initiatives)
popy = pop.groupby(["region_id", "year"])["population"].sum()
reg_start = pt.groupby("region_id")["register_entry_date"].min().dt.year
adh = adh.merge(pt[["patient_id", "region_id"]], on="patient_id")
mc["year"] = mc["year_month"].str[:4].astype(int)
cases_y = mc.groupby(["region_id", "year"])["arf_cases"].sum()
programs = []
for _, p in ini.iterrows():
    regs = p["region_ids"].split(";")
    y0 = p["start_date"].year + (0 if p["start_date"].month <= 6 else 1)  # first mostly-covered year
    before = list(range(y0 - 3, y0)); after = list(range(y0, y0 + 3))
    full = before + after
    # comparison: other regions whose register was running for the whole window, and not in another program of the same aim
    same_aim = set(r for _, q in ini[ini["effect_on"] == p["effect_on"]].iterrows() for r in q["region_ids"].split(";"))
    remote = set(reg[reg["remoteness"].isin(["Remote", "Very Remote"])]["region_id"])
    others = [r for r in reg["region_id"] if r in remote and r not in same_aim and r not in regs
              and reg_start.get(r, 9999) <= min(full) - 1]
    item = {"id": p["initiative_id"], "name": p["name"], "type": p["type"], "regions": regs,
            "region_names": reg.set_index("region_id").loc[regs, "health_region"].tolist(),
            "start": p["start_date"].strftime("%Y-%m-%d"), "end": None if pd.isna(p["end_date"]) else p["end_date"].strftime("%Y-%m-%d"),
            "aim": p["effect_on"], "years_before": [before[0], before[-1]], "years_after": [after[0], after[-1]],
            "comparison_regions": len(others)}
    if p["effect_on"] == "adherence":
        def mean_adh(rs, ys):
            x = adh[adh["region_id"].isin(rs) & adh["year"].isin(ys)]["adherence_pct"]
            return x.mean(), x.var(), len(x)
        pb_, pv, pn = mean_adh(regs, before); pa_, av, an = mean_adh(regs, after)
        ob, ov, on = mean_adh(others, before); oa, oav, oan = mean_adh(others, after)
        did = (pa_ - pb_) - (oa - ob)
        se_ = math.sqrt(pv / pn + av / an + ov / on + oav / oan)
        item.update({"measure": "Average share of scheduled injections given",
                     "program_before": rd(pb_, 1), "program_after": rd(pa_, 1), "others_before": rd(ob, 1), "others_after": rd(oa, 1),
                     "effect": rd(did, 1), "lo": rd(did - 1.96 * se_, 1), "hi": rd(did + 1.96 * se_, 1), "unit": "percentage points"})
    else:
        def cases(rs, ys): return int(sum(cases_y.get((r, y), 0) for r in rs for y in ys))
        def py(rs, ys): return int(sum(popy.get((r, y), 0) for r in rs for y in ys))
        a1, a0 = cases(regs, after), cases(regs, before)
        c1, c0 = cases(others, after), cases(others, before)
        p1, p0, q1, q0 = py(regs, after), py(regs, before), py(others, after), py(others, before)
        l = math.log((a1 / p1) / (a0 / p0)) - math.log((c1 / q1) / (c0 / q0))
        s_ = math.sqrt(1 / a1 + 1 / a0 + 1 / c1 + 1 / c0)
        item.update({"measure": "ARF episodes per 100,000 people a year",
                     "program_before": rd(1e5 * a0 / p0, 1), "program_after": rd(1e5 * a1 / p1, 1),
                     "others_before": rd(1e5 * c0 / q0, 1), "others_after": rd(1e5 * c1 / q1, 1),
                     "cases_before": a0, "cases_after": a1,
                     "effect": rd(100 * (math.exp(l) - 1), 0), "lo": rd(100 * (math.exp(l - 1.96 * s_) - 1), 0),
                     "hi": rd(100 * (math.exp(l + 1.96 * s_) - 1), 0), "unit": "% change in rate, relative to comparison regions"})
    item["clear"] = bool(item["lo"] > 0 or item["hi"] < 0)
    programs.append(item)

# ---------------------------------------------------------------- D. trust: parse the raw HL7 feed
def parse_hl7(path: Path):
    msgs, cur = [], []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("#"):
            continue
        if not line.strip():
            if cur: msgs.append(cur); cur = []
            continue
        cur.append(line.rstrip("\r"))
    if cur: msgs.append(cur)
    out = []
    for m in msgs:
        segs = [s.split("|") for s in m]
        get = lambda name: [s for s in segs if s[0] == name]
        msh, pid, obr = get("MSH")[0], get("PID")[0], get("OBR")[0]
        ntes, obxs = get("NTE"), get("OBX")
        kv = dict(p.split("=", 1) for p in ntes[0][3].split(";") if "=" in p)
        st = [o for o in obxs if o[2] == "ST"][0]
        ct = [o for o in obxs if o[2] == "NM" and "99_ROC" in o[3]]
        hdr = [o for o in obxs if o[2] == "NM" and "99_ROC" not in o[3]][0]
        ctv = ct[0][5] if ct else '""'
        note = ntes[1][3] if len(ntes) > 1 else ""
        out.append({"message_control_id": msh[9], "msg_time": msh[6], "sample_id": pid[3],
                    "operator": obr[34] if len(obr) > 34 else "", "approver_raw": obr[32] if len(obr) > 32 else "",
                    "run": int(kv.get("Run", "0")), "device": kv.get("Device"), "version": kv.get("Version"),
                    "tube_lot": kv.get("TubeLot"), "tube_exp": kv.get("TubeExp"),
                    "mac": hdr[18] if len(hdr) > 18 else "", "analysis_time": hdr[19] if len(hdr) > 19 else "",
                    "result": st[5], "ct": None if ctv in ('""', "") else float(ctv),
                    "abort": note.split("; ", 1)[1] if "; " in note else ""})
    return pd.DataFrame(out)


h_raw = parse_hl7(DATA / "gas_poct_hl7_messages.txt")
dups = h_raw[h_raw.duplicated("message_control_id", keep="first")]
h = h_raw.drop_duplicates("message_control_id", keep="first").copy()  # resent messages are exact copies
h["at"] = pd.to_datetime(h["analysis_time"], format="%Y%m%d%H%M%S%z")
h["mt"] = pd.to_datetime(h["msg_time"], format="%Y%m%d%H%M%S%z")
dev_clinic = runs.drop_duplicates("device_serial").set_index("device_serial")["clinic_name"]
h["clinic"] = h["device"].map(dev_clinic)
h["community_id"] = h["clinic"].map(clinic_to_c)
h = h.merge(prog[["community_id", "region_id"]], on="community_id").merge(reg[["region_id", "jurisdiction"]], on="region_id")
h["local"] = [a.tz_convert(TZ[j]) for a, j in zip(h["at"], h["jurisdiction"])]
h["local_date"] = [x.date() for x in h["local"]]

# reconcile HL7 against the CSV
mrg = h.merge(runs, on="message_control_id", how="outer", indicator=True)
both = mrg[mrg["_merge"] == "both"]
same_result = (both["result"].str.lower() == both["interpretation"].str.lower())
same_ct = (both["ct"].round(2).fillna(-1) == both["ct_value"].fillna(-1))
same_dev = both["device"] == both["device_serial"]
dup_groups = h_raw[h_raw["message_control_id"].isin(dups["message_control_id"])].astype(str).groupby("message_control_id")
dup_full_copies = int(sum(len(g.drop_duplicates()) == 1 for _, g in dup_groups))
hl7_check = {"messages_in_file": int(len(h_raw)), "duplicates": int(len(dups)), "duplicates_identical": dup_full_copies,
             "duplicate_clinics": int(dups["device"].nunique()),
             "messages": int(len(h)), "csv_runs": int(len(runs)), "matched": int(len(both)),
             "only_in_hl7": int((mrg["_merge"] == "left_only").sum()), "only_in_csv": int((mrg["_merge"] == "right_only").sum()),
             "result_agrees": int(same_result.sum()), "ct_agrees": int(same_ct.sum()), "device_agrees": int(same_dev.sum()),
             "utc_date_differs": int((h["at"].dt.date != pd.Series(h["local_date"], index=h.index)).sum())}
delay = (h["mt"] - h["at"]).dt.total_seconds()
hl7_check.update({"delay_median_s": int(delay.median()), "delay_max_s": int(delay.max()),
                  "delay_over_5min_pct": rd(100 * (delay > 300).mean(), 1), "delay_over_30min": int((delay > 1800).sum())})

# D1. analyser failure rates against funnel limits (first runs only: a repeat is not independent)
h = h.sort_values(["device", "at"])
first = h.merge(runs[["message_control_id", "run_sequence"]], on="message_control_id")
first = first[first["run_sequence"] == 1].copy()
first["fail"] = ~first["result"].str.lower().isin(["detected", "not detected"])
p0 = first["fail"].mean()
funnel = []
for clinic, g in first.groupby("clinic"):
    n, k = len(g), int(g["fail"].sum())
    p_hi = stats.binom.sf(k - 1, n, p0)  # P(X >= k)
    funnel.append({"clinic": clinic, "community_id": clinic_to_c[clinic], "name": name[clinic_to_c[clinic]], "n": n, "fails": k,
                   "pct": rd(100 * k / n, 1), "p_high": rd(p_hi, 4),
                   "flag": "check" if p_hi < 0.001 else "watch" if p_hi < 0.025 else "ok"})
limits = []
for n in sorted(set([5, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 500, 600, 700])):
    limits.append({"n": n, "u95": rd(100 * stats.binom.ppf(0.975, n, p0) / n, 2), "u998": rd(100 * stats.binom.ppf(0.999, n, p0) / n, 2)})


def group_rates(col):
    out = []
    for key, g in first.groupby(col):
        n, k = len(g), int(g["fail"].sum())
        out.append({"key": key, "n": n, "pct": rd(100 * k / n, 1), "p_high": rd(stats.binom.sf(k - 1, n, p0), 4)})
    return out


lot_rates, ver_rates = group_rates("tube_lot"), group_rates("version")
protocol = d.assign(rep=d["result_1"].str.contains("Repeat|Abort")).groupby("collected_according_to_protocol")["rep"].agg(["mean", "size"])

# D2. silent analysers: long gaps between results, compared with the analyser's usual pace
silent = []
for dev, g in h.groupby("device"):
    times = g["local"].sort_values().tolist()
    c = g["community_id"].iloc[0]
    days_active = (times[-1] - times[0]).days or 1
    per_day = len(times) / days_active
    gaps = [(times[i - 1], times[i]) for i in range(1, len(times))]
    end_local = pd.Timestamp(END.date()).tz_localize(times[-1].tz) + pd.Timedelta(hours=23, minutes=59)
    gaps.append((times[-1], end_local))  # still quiet at the end of the data?
    for a, b in gaps:
        gd = (b - a).total_seconds() / 86400
        expected = per_day * gd
        if gd < 28 or stats.poisson.pmf(0, expected) >= 0.01:
            continue
        vis = v[(v["community_id"] == c) & (v["visit_date"] > a.tz_localize(None).normalize()) & (v["visit_date"] < b.tz_localize(None).normalize())]
        elig = int((vis["eligible_for_poct_trial"] == "Yes").sum())
        # Keep a gap if the clinic kept swabbing without the analyser, or if it is very unlikely to be chance.
        if elig > 0:
            kind = "analyser_not_used"     # clinic still swabbing, analyser silent: device problem
        elif stats.poisson.pmf(0, expected) < 0.001:
            kind = "no_visits" if len(vis) == 0 else "few_visits"
        else:
            continue
        silent.append({"kind": kind, "device": dev, "clinic": g["clinic"].iloc[0], "community_id": c, "name": name[c],
                           "from": a.strftime("%Y-%m-%d"), "to": b.strftime("%Y-%m-%d"), "days": int(round(gd)),
                           "expected_runs": rd(expected, 1), "ongoing": b == end_local,
                           "visits_in_gap": int(len(vis)), "eligible_visits_in_gap": int((vis["eligible_for_poct_trial"] == "Yes").sum())})

# D3. communities going quiet: last 3 full months vs the same months in earlier years
last3 = [LAST_FULL - i for i in range(2, -1, -1)]
vm = v.assign(m=v["visit_date"].dt.to_period("M")).groupby(["community_id", "m"]).size()
FIRST_M = pd.Period("2023-01", "M")
ALL_M = list(pd.period_range(FIRST_M, LAST_FULL, freq="M"))


def window_usual(c, m):
    """Visits in the 3 months to m, and the usual count for those same 3 calendar months in the other years."""
    win = [m - 2, m - 1, m]
    obs = sum(vm.get((c, x), 0) for x in win)
    others = [sum(vm.get((c, x + 12 * y), 0) for x in win) for y in (-2, -1, 1, 2)
              if all(FIRST_M <= x + 12 * y <= LAST_FULL for x in win)]
    return obs, (float(np.mean(others)) if others else None)


def quiet_flag(obs, usual):
    if usual is None or usual < 6:
        return "too_small"
    p = stats.poisson.cdf(obs, usual)
    return "check" if (p < 0.01 and obs / usual < 0.5) else "watch" if (p < 0.05 and obs / usual < 0.7) else "ok"


quiet = []
for c in prog["community_id"]:
    obs, usual = window_usual(c, LAST_FULL)
    flag = quiet_flag(obs, usual)
    # quiet spells over the whole period (rolling 3-month windows), merged into episodes
    flagged = [m for m in ALL_M[2:] if quiet_flag(*window_usual(c, m)) == "check"]
    episodes = []
    for m in flagged:
        if episodes and m - 1 == episodes[-1]["to_m"]:
            episodes[-1]["to_m"] = m
        else:
            episodes.append({"from_m": m - 2, "to_m": m})
    for e in episodes:
        months = pd.period_range(e["from_m"], e["to_m"], freq="M")
        o = sum(vm.get((c, x), 0) for x in months)
        u = np.mean([sum(vm.get((c, x + 12 * y), 0) for x in months) for y in (-2, -1, 1, 2)
                     if all(FIRST_M <= x + 12 * y <= LAST_FULL for x in months)] or [np.nan])
        e.update({"from": str(e.pop("from_m")), "to": str(e.pop("to_m")), "visits": int(o), "usual": rd(u, 1)})
    series = []
    for m in ALL_M:
        others = [vm.get((c, m + 12 * y), 0) for y in (-2, -1, 1, 2) if FIRST_M <= m + 12 * y <= LAST_FULL]
        series.append({"m": str(m), "obs": int(vm.get((c, m), 0)), "usual": rd(np.mean(others), 1) if others else None})
    quiet.append({"id": c, "name": name[c], "obs": int(obs), "expected": rd(usual, 1), "ratio": rd(obs / usual, 2) if usual else None,
                  "flag": flag, "episodes": episodes, "series": series})

# D4. analyser vs lab culture on the same swab
pc = t[(t["test_type"] == "PoCT") & t["lab_culture_result"].notna() & t["final"].isin(VALID)]
pc = pc[pc["result_2_if_repeat"].fillna(pc["result_1"]).isin(VALID)]  # analyser's own valid answer only
tp = int(((pc["final"] == "Strep A detected") & (pc["lab_culture_result"] == "Strep A detected")).sum())
fn = int(((pc["final"] == "Strep A not detected") & (pc["lab_culture_result"] == "Strep A detected")).sum())
tn = int(((pc["final"] == "Strep A not detected") & (pc["lab_culture_result"] == "Strep A not detected")).sum())
fp = int(((pc["final"] == "Strep A detected") & (pc["lab_culture_result"] == "Strep A not detected")).sum())
agreement = {"paired": int(len(pc)), "tp": tp, "fn": fn, "tn": tn, "fp": fp,
             "sensitivity": wilson(tp, tp + fn), "specificity": wilson(tn, tn + fp)}

# D5. register traps
reg_names = reg.set_index("region_id")["health_region"]
register_start = [{"region_id": r, "region": reg_names[r], "first_year": int(y)} for r, y in reg_start.items() if y > 2010]
r06 = cases_y.loc["R06"]
reporting = {"region": reg_names["R06"], "before_2015_avg": rd(r06.loc[2010:2014].mean(), 1), "from_2015_avg": rd(r06.loc[2015:2019].mean(), 1)}

out = {
    "data_through": END.strftime("%Y-%m-%d"), "last_full_month": str(LAST_FULL),
    "impact": {"communities": len(poct_ids), "comparison_communities": [{"id": c, "name": name[c]} for c in ctrl_ids],
               "pooled_before": pooled_before, "pooled_after": pooled_after, "days_diff": days_diff,
               "ctrl_before": ctrl_b, "ctrl_after": ctrl_a, "per_community": per_c, "event": ev},
    "arf": arf_block, "programs": programs,
    "trust": {"hl7": hl7_check, "fail_overall_pct": rd(100 * p0, 2), "funnel": funnel, "limits": limits,
              "lot_rates": lot_rates, "version_rates": ver_rates,
              "protocol": {k: {"repeat_pct": rd(100 * r["mean"], 1), "n": int(r["size"])} for k, r in protocol.iterrows()},
              "silent": silent, "quiet": quiet, "quiet_months": [str(m) for m in last3],
              "agreement": agreement, "register_start": register_start, "reporting": reporting},
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text("// Generated by pipeline/build_silver.py. Do not edit by hand.\nwindow.SILVER = " + json.dumps(out, separators=(",", ":"), default=str) + ";\n", encoding="utf-8")

# ---------------------------------------------------------------- console summary (for checking)
print("HL7:", hl7_check)
print("Time to treatment before/after:", pooled_before, pooled_after, "diff", days_diff, "ctrl", ctrl_b, ctrl_a)
print("ARF:", {k: arf_block[k] for k in ["communities", "before", "after", "ctrl_before", "ctrl_after", "rr_poct", "rr_ctrl", "rrr", "linked_to_program_visit"]})
for p in programs:
    print("Program", p["id"], p["name"], p["program_before"], "->", p["program_after"], "| others", p["others_before"], "->", p["others_after"], "| effect", p["effect"], p["lo"], p["hi"], p["unit"], "clear" if p["clear"] else "")
print("Funnel flags:", [(f["name"], f["fails"], f["n"], f["flag"]) for f in funnel if f["flag"] != "ok"])
print("Lots/versions flagged:", [x for x in lot_rates + ver_rates if x["p_high"] < 0.025])
print("Silent:", silent)
print("Quiet now:", [(q["name"], q["obs"], q["expected"], q["flag"]) for q in quiet if q["flag"] in ("check", "watch")])
print("Quiet spells:", [(q["name"], e) for q in quiet for e in q["episodes"]])
print("Agreement:", agreement)
print("Register start:", register_start, "reporting:", reporting)
