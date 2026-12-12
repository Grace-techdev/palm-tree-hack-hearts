"""Service-level forecasts and the policy suggestions they trigger.

Run from namashworks/:  python pipeline/build_forecast.py
Writes docs/data/forecast.js.

Everything is an aggregate for a region or a clinic: no person is scored.
Method (deliberately simple, so a clinic manager can follow it):
  forecast(month) = average of the same calendar month in the last two years
                    x trend (last 12 full months / the 12 before, kept within 0.8 to 1.2)
The 80% range comes from a backtest: the same method, run as if it were the end
of 2024, forecasting each month of 2025, then compared with what happened. The
forecast is also scaled by last year's median miss, so a method that ran high is corrected.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_metrics import DATA, ROOT, build_rows, load  # noqa: E402

OUT = ROOT / "docs" / "data" / "forecast.js"
HORIZON = ["2026-01", "2026-02", "2026-03"]
TUBE_REPEAT = None  # set from the data below


def series(df, key):
    return df.groupby("month")[{"tests": "tested"}.get(key, key)].sum()


def forecast_one(s: pd.Series, target: pd.Period, last_full: pd.Period, use_trend: bool = True) -> float:
    same = [s.get(str(target - 12 * k), np.nan) for k in (1, 2) if target - 12 * k <= last_full]
    same = [x for x in same if not np.isnan(x)]
    if not same:
        return np.nan
    last12 = [str(last_full - i) for i in range(12)]
    prev12 = [str(last_full - 12 - i) for i in range(12)]
    a, b = s.reindex(last12).fillna(0).sum(), s.reindex(prev12).fillna(0).sum()
    trend = min(1.2, max(0.8, a / b)) if (b > 0 and use_trend) else 1.0
    return float(np.mean(same) * trend)


def main():
    com, reg, v, t, tr = load()
    df = build_rows(v, t, tr)
    runs = pd.read_csv(DATA / "gas_poct_runs.csv")
    repeat_rate = (runs["run_sequence"] == 2).sum() / (runs["run_sequence"] == 1).sum()
    last_full = pd.Period(df["visit_date"].max(), "M") - 1      # Nov 2025 (Dec is a part month)
    prog = com[com["community_id"].isin(df["community_id"].unique())].merge(reg[["region_id", "health_region"]], on="region_id")

    areas = [("ALL", "All program communities", prog["community_id"].tolist())]
    for (rid, rname), g in prog.groupby(["region_id", "health_region"]):
        areas.append((rid, rname, g["community_id"].tolist()))

    out_areas, all_ratios = [], []
    for aid, aname, ids in areas:
        sub = df[df["community_id"].isin(ids)]
        row = {"id": aid, "name": aname}
        for key in ("tests", "pos"):
            s = series(sub, key)
            # backtest: pretend it is the end of Nov 2024, forecast Dec 2024 to Nov 2025 one at a time
            bt_last = last_full - 12
            ratios, bt = [], []
            for k in range(1, 13):
                tgt = bt_last + k
                f = forecast_one(s[s.index <= str(bt_last)], tgt, bt_last)
                actual = float(s.get(str(tgt), 0))
                if f and f > 0:
                    ratios.append(actual / f)
                    bt.append({"m": str(tgt), "forecast": round(f, 1), "actual": int(actual)})
            ratios = np.array(ratios)
            mape = float(np.mean(np.abs(ratios - 1))) if len(ratios) else None
            lo_r, hi_r = (np.percentile(ratios, 10), np.percentile(ratios, 90)) if len(ratios) >= 6 else (0.7, 1.3)
            bias = float(np.median(ratios)) if len(ratios) >= 6 else 1.0  # if last year ran high or low, correct for it
            if key == "tests" and aid != "ALL":
                all_ratios.extend(ratios.tolist())
            fc = []
            for m in HORIZON:
                f = forecast_one(s, pd.Period(m, "M"), last_full)
                fc.append({"m": m, "mid": round(f * bias, 1), "lo": round(f * lo_r, 1), "hi": round(f * hi_r, 1)})
            hist = [{"m": str(p), "v": int(s.get(str(p), 0))} for p in pd.period_range("2023-01", last_full, freq="M")]
            row[key] = {"history": hist, "forecast": fc, "backtest": bt, "mape_pct": round(100 * mape, 1) if mape is not None else None,
                        "range_ratio": [round(float(lo_r), 3), round(float(hi_r), 3)], "bias": round(bias, 3),
                        "last3_actual": int(sum(s.get(str(last_full - i), 0) for i in range(3))),
                        "same3_last_year": int(sum(s.get(str(pd.Period(m, "M") - 12), 0) for m in HORIZON))}
        out_areas.append(row)

    # Clinic tube orders for the next 3 months (analyser communities only)
    orders = []
    poct_c = prog[prog["poct_start_date"].notna()]
    for _, c in poct_c.sort_values("community_name").iterrows():
        s = series(df[df["community_id"] == c["community_id"]], "poct")
        start = pd.Period(c["poct_start_date"], "M")
        months_live = (last_full - start).n + 1
        live = s[s.index >= str(start)]
        parts = [forecast_one(live, pd.Period(m, "M"), last_full, use_trend=False) for m in HORIZON]  # rollout makes the trend misleading
        if months_live >= 13 and not any(np.isnan(p) for p in parts):
            f = sum(parts)
            basis = "same months last year"
        else:  # too new for seasonal history: use the recent pace
            f = 3 * float(np.mean([s.get(str(last_full - i), 0) for i in range(3)]))
            basis = "average of the last 3 months (analyser too new for a seasonal pattern)"
        hi = f * 1.3 + 1.645 * math.sqrt(max(f, 1))  # generous upper bound: running out costs more than spare tubes
        tubes = int(math.ceil(hi * (1 + repeat_rate)))
        orders.append({"community_id": c["community_id"], "community": c["community_name"], "clinic": c["clinic_name"],
                       "expected_tests": round(f, 1), "suggested_tubes": tubes, "basis": basis})

    out = {"horizon": HORIZON, "last_full_month": str(last_full), "repeat_rate_pct": round(100 * repeat_rate, 1),
           "areas": out_areas, "tube_orders": orders,
           "overall_backtest_mape_pct": round(100 * float(np.mean(np.abs(np.array(all_ratios) - 1))), 1)}
    OUT.write_text("// Generated by pipeline/build_forecast.py. Aggregates only.\nwindow.FORECAST = " + json.dumps(out, separators=(",", ":")) + ";\n", encoding="utf-8")

    print(f"Wrote {OUT.relative_to(ROOT)}; repeat rate {out['repeat_rate_pct']}%; region test backtest error {out['overall_backtest_mape_pct']}%")
    for a in out_areas:
        tf, pf = a["tests"], a["pos"]
        print(f"  {a['name']:<26} tests MAPE {tf['mape_pct']}%  Q1-2026 tests {sum(x['mid'] for x in tf['forecast']):.0f} "
              f"(last yr {tf['same3_last_year']})  positives {sum(x['mid'] for x in pf['forecast']):.0f} (last3 actual {pf['last3_actual']})")
    print("  tubes:", [(o["community"], o["suggested_tubes"]) for o in orders[:6]], "... total", sum(o["suggested_tubes"] for o in orders))


if __name__ == "__main__":
    main()
