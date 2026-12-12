"""Precompute the family-facing community view from the cleaned tables.

Reads data/clean/gas_visits.csv, data/clean/gas_tests.csv and data/communities.csv,
writes community/data.js (a single `window.COMMUNITY_DATA = {...}` assignment so the
app runs offline with no build step).

Rules applied here, so the browser never sees anything it should not show:
- only aggregated counts per community and month leave this script, and they are
  turned into words: counts under 5 become "a few", larger ones are rounded to 5;
- a community is only compared with its own usual for the same time of year;
- rows with exclude_from_counts = Yes are left out; December 2025 (half month) is
  not published.
"""
import csv
import json
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "data.js"

FIRST_MONTH = (2023, 3)   # first month with a full three-month window
LAST_MONTH = (2025, 11)   # last full month; data stops 15 December 2025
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
    """The month and the two months before it."""
    return [add_months(y, m, -k) for k in (2, 1, 0)]


def window_ok(y, m):
    months = window(y, m)
    return months[0] >= (2023, 1) and months[-1] <= LAST_MONTH


def publish_date(y, m):
    """First weekday on or after the 2nd of the following month."""
    ny, nm = add_months(y, m, 1)
    d = date(ny, nm, 2)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return f"{d.day} {MONTH_NAMES[d.month - 1]} {d.year}"


def words(n):
    if n == 0:
        return "none"
    if n < 5:
        return "a few"
    return f"about {int(round(n / 5.0) * 5)}"


def level(now, usual):
    diff = now - usual
    if usual == 0:
        return "more" if now >= 5 else "usual"
    ratio = now / usual
    if ratio >= 1.3 and diff >= 3:
        return "more"
    if ratio <= 0.7 and diff <= -3:
        return "less"
    return "usual"


def main():
    communities = [c for c in read("data/communities.csv") if c["in_gas_trial"] == "Yes"]
    visits = [v for v in read("data/clean/gas_visits.csv") if v["exclude_from_counts"] == "No"]
    tests = [t for t in read("data/clean/gas_tests.csv") if t["exclude_from_counts"] == "No"]

    counts = defaultdict(int)          # (community, year, month) -> visits
    by_calendar_month = defaultdict(int)
    for v in visits:
        y, m = int(v["visit_date"][:4]), int(v["visit_date"][5:7])
        counts[(v["community_id"], y, m)] += 1
        if (y, m) <= LAST_MONTH:
            by_calendar_month[m] += 1

    # Season across the whole program (never per community: numbers too small).
    per_month = []
    for m in range(1, 13):
        years = 2 if m == 12 else 3    # December 2025 is a half month
        per_month.append(by_calendar_month[m] / years)
    mean = sum(per_month) / 12
    season = []
    for m, n in enumerate(per_month, start=1):
        rel = n / mean
        kind = "busier" if rel >= 1.1 else "quieter" if rel <= 0.88 else "middle"
        season.append({"month": MONTH_NAMES[m - 1], "rel": round(rel, 2), "kind": kind})

    valid = [t for t in tests if t["final_result"] in ("Strep A detected", "Strep A not detected")]
    found = sum(1 for t in valid if t["final_result"] == "Strep A detected")
    found_in_10 = round(10 * found / len(valid))

    poct_hours = sorted(float(t["result_turnaround_hours"]) for t in tests
                        if t["test_type"] == "PoCT" and t["result_turnaround_hours"])
    median_poct_hours = poct_hours[len(poct_hours) // 2]

    months = []
    y, m = FIRST_MONTH
    while (y, m) <= LAST_MONTH:
        months.append((y, m))
        y, m = add_months(y, m, 1)

    out_communities = []
    for c in sorted(communities, key=lambda c: c["community_name"]):
        cid = c["community_id"]
        updates = {}
        for (y, m) in months:
            now = sum(counts[(cid, yy, mm)] for yy, mm in window(y, m))
            others = []
            for oy in YEARS:
                if oy != y and window_ok(oy, m):
                    others.append(sum(counts[(cid, yy, mm)] for yy, mm in window(oy, m)))
            usual = sum(others) / len(others) if others else 0
            updates[f"{y}-{m:02d}"] = {
                "level": level(now, usual),
                "visits": words(now),
                "shared_on": publish_date(y, m),
            }
        out_communities.append({
            "id": cid,
            "name": c["community_name"],
            "clinic": c["clinic_name"],
            "poct_start": c["poct_start_date"] or None,
            "updates": updates,
        })

    data = {
        "synthetic": True,
        "now": f"{LAST_MONTH[0]}-{LAST_MONTH[1]:02d}",
        "months": [f"{y}-{m:02d}" for y, m in months],
        "season": season,
        "found_in_10": found_in_10,
        "poct_hours": round(median_poct_hours, 1),
        "communities": out_communities,
    }
    OUT.write_text("window.COMMUNITY_DATA = " + json.dumps(data, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    levels = defaultdict(int)
    for c in out_communities:
        levels[c["updates"][data["now"]]["level"]] += 1
    print(f"wrote {OUT.name}: {len(out_communities)} communities, {len(months)} months")
    print("levels in", data["now"], dict(levels))
    print("season", [(s["month"][:3], s["rel"], s["kind"]) for s in season])
    print("found in 10:", found_in_10, "| median PoCT hours:", median_poct_hours)


if __name__ == "__main__":
    main()
