# Clinic Network 3D map

A 3D map of Australia for App 1 (Clinic Network) of Strep A Connect. Every clinic in the Strep A program is a column at its location: height is visits in the month, colour and a written label show activity against the clinic's own usual (busier than usual, as usual, quieter than usual, too few to say). Synthetic data: no real clinics or patients.

## Open it

```bash
python3 -m http.server 5191 --directory clinics
```

Then open http://localhost:5191/map/demo.html. Opening `clinics/map/demo.html` from disk also works. No install, no build, no network: three.js is vendored in `vendor/` and the coastline is a local file, so it runs offline and deploys as static files.

URL options for the demo page: `?theme=day` (default is night), `?still` (no motion), `?region=R11`, `?clinic=C037`, `?month=2025-11`, `?window=3`, `?hide=C036` (show a clinic as not sharing).

## Demo keys

| Key | What it does |
| --- | --- |
| Space | Play or pause the timeline (January 2023 to November 2025) |
| Left / Right | Step one month |
| R | Fly to the next region |
| H | Help moment: an arc travels from the helping clinic to the busy clinic (Quandong Station to Boab Plains in QLD Region A) |
| N | Day or night theme |
| W | 1-month or 3-month window |
| Esc or 0 | Back to the whole network |
| K | Hide the key hints |

Mouse: click a region or its name to fly there, click a column to select a clinic, drag to turn the map, scroll to zoom.

## 30-second demo path

1. Open the page: the camera swoops in over Australia and the columns rise.
2. Press Space from an early month (drag the timeline back to 2023): columns rise and fall, the July to September dip shows in the timeline bars, and clinics light up with a beam as point-of-care testing starts (the counter on the right climbs to 38 of 43).
3. Press Esc, then click **QLD Region A**: the camera flies in, the four neighbours connect with soft arcs, Boab Plains pulses as busier than usual.
4. Press H: help travels from Quandong Station to Boab Plains.

## Embed in the app

```html
<script src="data.js"></script>
<script src="map/vendor/three.min.js"></script>
<script src="map/australia.js"></script>
<script src="map/clinic-map.js"></script>
```

```js
const map = ClinicMap.mount(element, {
  data: window.CLINIC_DATA,   // output of build_data.py
  month: '2025-11',           // or a month index
  window: '1',                // '1' or '3' months
  myClinicId: 'C037',         // marks "Your clinic" and opens on its region
  theme: 'day',               // 'day' (sand) or 'night' (deep teal)
  title: false,               // or a string; false hides the heading
  controls: true,             // timeline with Play and month slider
  legend: true,
  keys: false,                // true = demo keys on the whole window; false = only while the map has focus
  still: false,               // true disables motion; defaults to the system "reduce motion" setting
  canSeeCounts: (clinic) => true,   // return false to show only the activity level for a clinic
  canSeeStatus: (clinic) => true,   // return false for a clinic that is not sharing: neutral column, "Not sharing with the region", no counts
  onSelect: (clinic) => {},
  onMonthChange: (yyyyMm) => {},
  onRegionFocus: (regionOrNull) => {}
});
```

The element needs a height (for example 560px). The module injects its own styles, all under `.cmap`. Mount once and keep the element; if the app re-renders with `innerHTML`, move the same element back into place rather than mounting again.

| Call | Effect |
| --- | --- |
| `map.setMonth('2025-11')` or `map.setMonth(34)` | Show a month |
| `map.setWindow('3')` | 1-month or 3-month window |
| `map.play()`, `map.pause()`, `map.toggle()` | Timeline playback |
| `map.focusRegion('R11')` | Fly to a region and connect its clinics |
| `map.flyToClinic('C037')` | Fly to a clinic's region and ping the clinic |
| `map.overview()` | Back to the whole network |
| `map.showHelpArc(fromId, toId, { label, arrivedLabel })` | Animated arc from the helping clinic to the clinic that asked |
| `map.clearHelpArcs()` | Remove help arcs |
| `map.demoHelp()` | The H key: a sample help arc in the focused region |
| `map.refresh()` | Re-read `canSeeCounts` and `canSeeStatus` after a sharing setting changes |
| `map.setMyClinic(id)`, `map.setTheme('night')`, `map.resize()`, `map.destroy()` | Housekeeping |

Help board hook: when an offer is accepted, call `map.showHelpArc(offer.from, request.from)`.

## Data rules it keeps

- A clinic is compared only with its own usual for the time of year. Nothing is ranked and there is no league table; lists and labels follow map position.
- Counts under 5 arrive already suppressed from `build_data.py` and show as "<5" with a short fixed-height column. The timeline bars add up all clinics and draw each suppressed count as a small fixed amount, so they show the shape of the year, not exact totals.
- Status is always written in words next to the colour.
- No patient, visit or test-level data is loaded. "Synthetic data" is always on screen.
- Dim columns are clinics where point-of-care testing has not started; they glow from their `poct_start` month.

## Files

- `clinic-map.js`: the module (`window.ClinicMap`).
- `australia.js`: coastline rings (`window.AUSTRALIA_LAND`), derived from Natural Earth 1:50m (public domain). State borders are approximate straight lines for orientation only.
- `vendor/three.min.js`: three.js r149 (MIT, licence alongside).
- `demo.html`: full-screen demo page.
