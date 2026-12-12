# Clinic Network

Clinics in the same region see each other's Strep A activity at trend level (never patient detail), so a busy clinic can ask a neighbour for help and a quieter one can offer it. App 1 of Palm Tree's Strep A Connect platform (App 2, for families, lives in `community/`); both apps share one set of colour and type tokens.

## Run

```bash
python3 -m http.server 5191 --directory clinics
```

Then open http://localhost:5191. No install, no build, works offline. Opening `clinics/index.html` from disk also works.

To rebuild the data after changing `data/clean/`:

```bash
python3 clinics/build_data.py
```

## 60-second demo path

1. **Pick a clinic.** On the first screen choose **Boab Plains Clinic** (QLD Region A).
2. **My region.** A 3D map flies to your region (one column per clinic, height is visits; press play on its timeline to run 2023 to 2025), with the four neighbouring clinics as tiles in name order below. Boab Plains is *busier than usual* in November 2025 (21 visits against a usual 10 for November); Brolga Well is *quieter than usual*; counts under 5 show as "<5". Step back a month with the arrows, or switch to the 3-month window for steadier numbers.
3. **Clinic trend.** Click **View trend** on any tile: visits against that clinic's own usual for the time of year, 2023 to 2025.
4. **Ask for help.** Open **Help board**, keep the default "2 × extra staff for skin-sore clinics, next week" and click **Post to the region**.
5. **Offer help.** In **Viewing as** (top right) switch to **Quandong Station Health Centre**. The region view now flags Boab Plains' request. Open **Help board** and click **Offer help**.
6. **Close the loop.** Switch back to **Boab Plains Clinic**, open **Help board** and click **Accept**: the map draws the help travelling from Quandong Station to Boab Plains, and the request shows "Help arranged".
7. **What we share.** As any clinic, open **What we share** and turn off "Monthly counts": neighbours then see only the activity level. Patient records and diagnoses are locked to "never shared".

**Reset demo** (bottom right) clears requests, offers and settings.

## How it works

- `build_data.py` reads `data/clean/` (rows with `exclude_from_counts = Yes` are left out) and writes `data.js`: per clinic, per month, visits, tests, positives and the share treated the same day, for a 1-month and a 3-month window. Only the 43 clinics in the Strep A program are included.
- **Usual** is the clinic's own count for the same window in the other years, so the July to September dip is allowed for. **Busier** is at least 25% above usual, **quieter** at least 25% below, and a gap of fewer than 3 visits counts as usual.
- Every count under 5 is replaced before it leaves the script and shows as "<5". No patient, visit or test identifiers are written.
- **Indicators on the map.** "Column shows" switches the column height between visits, visits with skin sores, visits with sore throat, Strep A positive swabs, rheumatic fever (ARF) episodes, new rheumatic heart disease (RHD) diagnoses and heart valve surgery. Each clinic's label lists all of them. Skin sores and sore throat come from the reason recorded for the visit; ARF, RHD and surgery come from the register, counted by the community the person lives in, over the 12 months up to the month shown (they are too rare for a 1 or 3 month window). They leave the script only as counts per clinic, with the same "<5" rule.
- ARF, RHD and surgery follow infections by months to years. They are context for a clinic, not a measure of what testing did this year.
- December 2025 is a half month, so trends stop at November 2025.
- Clinics are listed by name or map position, never ranked. A clinic is compared only with its own history.
- The 3D map is the module in `clinics/map/` (three.js is vendored, so it works offline). If WebGL is not available the region view falls back to a flat map.
- **Follow-up list** (Clinic trend, your own clinic only): positive Strep A tests not treated at the same visit in the 8 weeks to the month shown, still-waiting first with days waiting, then those treated later. It is the clinic's own list and is never shown for a neighbour. `build_state.py` writes it to `state.js`.
- **State view** (health department): every region for the month shown, with tests, the share positive against the region's own usual for that time of year ("Above usual" at 5 points or more, with at least 20 tests), how many clinics are busier than usual, and a "Rise likely" heads-up for the coming wet-season month. "Rise likely" is a stand-in until Bureau of Meteorology rainfall is added: it uses only past years' positive share for that month, with no statistical test. Rebuild with `python3 clinics/build_state.py`.
- Requests, offers and sharing settings are kept in the browser (`localStorage`); there is no server. The dataset has no staffing data, so "busier" means more visits than the clinic's own usual, not a staffing measure.

Synthetic data: no real clinics or patients.
