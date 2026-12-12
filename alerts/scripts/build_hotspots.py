"""Precompute which communities are seeing much more Strep A than usual this month.

Reads data/communities.csv and data/clean/gas_visits.csv, writes
alerts/demo/hotspots.json and alerts/demo/hotspots.js (the same object assigned to
`window.PALM_TREE_HOTSPOTS`, so the trigger page also works opened from a file).

Same comparison as the family app (community/build_data.py): visits in the month plus
the two months before it, against the same three months in the other years, for the
same community only. November 2025 is treated as the current month (last full month).

Only words and a rounded ratio leave this script: no counts, no people.

Run from the repo root:  python3 alerts/scripts/build_hotspots.py
"""
import csv
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = Path(__file__).resolve().parents[1] / "demo"

NOW = (2025, 11)
YEARS = (2023, 2024, 2025)
MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July",
               "August", "September", "October", "November", "December"]


def read(path):
    with open(ROOT / path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def add_months(y, m, k):
    i = y * 12 + (m - 1) + k
    return i // 12, i % 12 + 1


def window(y, m):
    return [add_months(y, m, -k) for k in (2, 1, 0)]


def window_ok(y, m):
    months = window(y, m)
    return months[0] >= (2023, 1) and months[-1] <= NOW


def level(now, usual):
    """much_more: at least 1.5 times the usual and 5 or more extra visits.
    more: at least 1.3 times and 3 or more extra (the family app's rule)."""
    diff = now - usual
    if usual == 0:
        return "more" if now >= 5 else "usual"
    ratio = now / usual
    if ratio >= 1.5 and diff >= 5:
        return "much_more"
    if ratio >= 1.3 and diff >= 3:
        return "more"
    if ratio <= 0.7 and diff <= -3:
        return "less"
    return "usual"


def compare(counts, cid, y, m):
    now = sum(counts[(cid, yy, mm)] for yy, mm in window(y, m))
    others = [sum(counts[(cid, yy, mm)] for yy, mm in window(oy, m))
              for oy in YEARS if oy != y and window_ok(oy, m)]
    usual = sum(others) / len(others) if others else 0
    return now, usual


def main():
    communities = [c for c in read("data/communities.csv") if c["in_gas_trial"] == "Yes"]
    visits = [v for v in read("data/clean/gas_visits.csv") if v["exclude_from_counts"] == "No"]
    counts = defaultdict(int)
    for v in visits:
        counts[(v["community_id"], int(v["visit_date"][:4]), int(v["visit_date"][5:7]))] += 1

    out = []
    for c in sorted(communities, key=lambda c: c["community_name"]):
        cid = c["community_id"]
        now, usual = compare(counts, cid, *NOW)
        lvl = level(now, usual)
        streak = 0
        y, m = NOW
        while window_ok(y, m) and level(*compare(counts, cid, y, m)) in ("more", "much_more"):
            streak += 1
            y, m = add_months(y, m, -1)
        out.append({
            "id": cid,
            "name": c["community_name"],
            "clinic": c["clinic_name"],
            "poct": bool(c["poct_start_date"]),
            "level": lvl,
            "times_usual": round(now / usual, 1) if usual else None,
            "months_in_a_row": streak,
        })

    data = {
        "synthetic": True,
        "month": f"{NOW[0]}-{NOW[1]:02d}",
        "month_label": f"{MONTH_NAMES[NOW[1] - 1]} {NOW[0]}",
        "rule": "Visits in the month and the two before it, against the same three months "
                "in the other years, same community only. Much more: at least 1.5 times "
                "the usual and 5 or more extra visits.",
        "communities": out,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "hotspots.json").write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    (OUT_DIR / "hotspots.js").write_text(
        "window.PALM_TREE_HOTSPOTS = " + json.dumps(data, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    tally = defaultdict(int)
    for c in out:
        tally[c["level"]] += 1
    print(f"wrote hotspots for {len(out)} communities, {data['month_label']}: {dict(tally)}")
    for c in out:
        if c["level"] == "much_more":
            print("  much more:", c["id"], c["name"], c["times_usual"], "x,", c["months_in_a_row"], "months in a row")


if __name__ == "__main__":
    main()
