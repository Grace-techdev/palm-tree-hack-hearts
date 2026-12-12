// Hours, Not Days: front end. Plain JavaScript, no libraries, works offline.
// All numbers come from window.HND_DATA (gowild/site/data.js), which
// gowild/build_data.py builds from data/clean/. Small counts are already
// suppressed in that file.
(function () {
  "use strict";

  const D = window.HND_DATA;
  const S = D.scopes;
  const META = D.meta;
  const COMMS = D.communities;
  const REGIONS = Object.fromEntries(D.regions.map((r) => [r.id, r]));
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const SVGNS = "http://www.w3.org/2000/svg";

  const state = { scope: "ALL", grain: "monthly", win: "last3" };
  // ?still=1 skips the motion (for screenshots and printing).
  const STILL = new URLSearchParams(location.search).get("still") === "1";

  // ---------- helpers ------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const isNum = (v) => typeof v === "number" && isFinite(v);
  const fmtCount = (v) => (v === "<5" ? "<5" : isNum(v) ? v.toLocaleString("en-AU") : "–");
  const monthLabel = (m) => MON[+m.slice(5, 7) - 1] + " " + m.slice(0, 4);
  const monthLong = (m) => MONTH_LONG[+m.slice(5, 7) - 1] + " " + m.slice(0, 4);
  const shortMonth = (m) => MON[+m.slice(5, 7) - 1] + " " + m.slice(2, 4);
  const quarterLabel = (q) => {
    const y = q.slice(0, 4), n = +q.slice(6);
    return MON[(n - 1) * 3] + "–" + MON[(n - 1) * 3 + 2] + " " + y;
  };
  const periodLabel = (p) => (p.includes("Q") ? quarterLabel(p) : monthLabel(p));
  const isPartial = (p) => p === META.partial_month || p === "2025-Q4";
  const minutes = (h) => Math.round(h * 60);
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  function scopeName(sc) {
    return sc.kind === "all" ? "Whole program" : sc.label;
  }

  const tip = $("tip");
  function showTip(html, evt) {
    tip.innerHTML = html;
    tip.hidden = false;
    const x = Math.min(evt.clientX + 16, window.innerWidth - 300);
    const y = Math.max(evt.clientY - 10 - tip.offsetHeight, 8);
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  function hideTip() { tip.hidden = true; }

  function countUp(node, target, decimals, ms) {
    const t0 = performance.now();
    function frame(t) {
      const k = STILL ? 1 : Math.min(1, Math.max(0, t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      node.textContent = (target * e).toFixed(decimals);
      if (k < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // ---------- 1. hero: the race -----------------------------------------
  const ALL = S.ALL.total;
  const LAB_H = ALL.tat_lab_h;
  const POCT_H = ALL.tat_poct_h;

  function initHero() {
    document.querySelectorAll('[data-fill="labH"]').forEach((n) => (n.textContent = LAB_H));
    document.querySelectorAll('[data-fill="poctH"]').forEach((n) => (n.textContent = POCT_H));
    const scale = $("raceScale");
    [[0, "0 h"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [LAB_H, LAB_H + " h"]].forEach(([h, lab]) => {
      const s = document.createElement("span");
      s.style.left = (100 * h) / LAB_H + "%";
      s.textContent = lab;
      scale.appendChild(s);
    });
    const days = $("heroDays");
    const tp = ALL.ttt_poct;
    const segs = [
      ["d0", tp.same_day_pct, "same day as the test"],
      ["d12", tp.d1_2_pct, "1–2 days later"],
      ["d3", tp.d3_plus_pct, "3+ days later"],
    ].filter((s) => isNum(s[1]) && s[1] > 0);
    segs.forEach(([cls, pct, lab]) => {
      const d = document.createElement("div");
      d.className = "day " + cls;
      d.dataset.w = pct;
      d.innerHTML = "<b>" + pct + "%</b><span>" + lab + "</span>";
      days.appendChild(d);
    });
    const note = document.createElement("p");
    note.className = "caveat";
    note.innerHTML =
      "Of " + fmtCount(tp.treated) + " treated positive analyser tests (Jan 2023 to Nov 2025), " +
      fmtCount(tp.same_day) + " were treated on the day and " + fmtCount(tp.d1_2) +
      " one or two days later. The test is fast; the step from result to treatment is where time is still lost.";
    days.after(note);
    $("replay").addEventListener("click", runRace);
  }

  let raceTimer = null;
  function runRace() {
    const fillLab = $("fillLab"), runLab = $("runLab"), fillPoct = $("fillPoct"), runPoct = $("runPoct");
    const timeLab = $("timeLab"), timePoct = $("timePoct"), flag = $("doneFlag");
    const then = document.querySelector(".then");
    flag.classList.remove("on");
    then.classList.remove("on");
    document.querySelectorAll(".day").forEach((d) => (d.style.width = "0"));
    cancelAnimationFrame(raceTimer);
    const DUR = 5200; // ms for the lab lane to reach its median
    const t0 = performance.now();
    function frame(t) {
      const k = STILL ? 1 : Math.min(1, Math.max(0, t - t0) / DUR);
      const ease = k < 1 ? 1 - Math.pow(1 - k, 1.6) : 1;
      const hLab = LAB_H * ease;
      const pctLab = (100 * hLab) / LAB_H;
      fillLab.style.width = pctLab + "%";
      runLab.style.left = pctLab + "%";
      const d = Math.floor(hLab / 24), h = Math.round(hLab % 24);
      timeLab.textContent = hLab < 24 ? Math.round(hLab) + " h" : d + "d " + h + "h";
      const hP = Math.min(POCT_H, hLab);
      const pctP = (100 * hP) / LAB_H;
      fillPoct.style.width = pctP + "%";
      runPoct.style.left = pctP + "%";
      timePoct.textContent = minutes(hP) + " min";
      if (hP >= POCT_H) flag.classList.add("on");
      if (k < 1) raceTimer = requestAnimationFrame(frame);
      else {
        timeLab.textContent = LAB_H + " h";
        then.classList.add("on");
        setTimeout(() => document.querySelectorAll(".day").forEach((dd) => (dd.style.width = dd.dataset.w + "%")), 250);
      }
    }
    raceTimer = requestAnimationFrame(frame);
  }

  // ---------- 2. rollout map ---------------------------------------------
  const MAP = { lonMin: 112.5, lonMax: 154.5, latMax: -9.5, latMin: -44.2, k: 19, kx: Math.cos((26 * Math.PI) / 180) };
  const proj = (lon, lat) => [(lon - MAP.lonMin) * MAP.k * MAP.kx, (MAP.latMax - lat) * MAP.k];
  const PROGRAM = COMMS.filter((c) => c.in_program);
  const WITH_ANALYSER = PROGRAM.filter((c) => c.poct_start).sort((a, b) => a.poct_start.localeCompare(b.poct_start));
  let mapNodes = {};
  let mapIdx = 0;
  let playing = null;

  function initMap() {
    const svg = $("map");
    const [W] = proj(MAP.lonMax, MAP.latMax);
    const [, H] = proj(MAP.lonMin, MAP.latMin);
    svg.setAttribute("viewBox", "0 0 " + W.toFixed(0) + " " + H.toFixed(0));
    const g0 = el("g", {}, svg);
    for (let lon = 115; lon <= 154; lon += 5) {
      const [x1, y1] = proj(lon, MAP.latMax), [, y2] = proj(lon, MAP.latMin);
      el("line", { x1, y1, x2: x1, y2, class: "grat" }, g0);
    }
    for (let lat = -10; lat >= -44; lat -= 5) {
      const [x1, y1] = proj(MAP.lonMin, lat), [x2] = proj(MAP.lonMax, lat);
      el("line", { x1, y1, x2, y2: y1, class: "grat" }, g0);
    }
    window.AUSTRALIA_OUTLINE.forEach((ring) => {
      const d = ring.map((p, i) => (i ? "L" : "M") + proj(p[0], p[1]).map((v) => v.toFixed(1)).join(",")).join("") + "Z";
      el("path", { d, class: "land" }, svg);
    });
    [["WA", 119, -25.5], ["NT", 130.2, -21.5], ["SA", 136.2, -29.8], ["QLD", 144.2, -24.5], ["NSW", 145.2, -30.2]].forEach(([t, lon, lat]) => {
      const [x, y] = proj(lon, lat);
      const tx = el("text", { x, y, class: "state", "text-anchor": "middle" }, svg);
      tx.textContent = t;
    });
    const tipBox = $("mapTip");
    COMMS.forEach((c) => {
      const [x, y] = proj(c.lon, c.lat);
      const g = el("g", { class: "c off", transform: "translate(" + x.toFixed(1) + "," + y.toFixed(1) + ")", tabindex: c.has_data ? 0 : -1, role: c.has_data ? "button" : "img", "aria-label": c.name }, svg);
      el("circle", { r: 5, class: "halo" }, g);
      el("circle", { r: c.in_program ? 6.5 : 4.5, class: "core" }, g);
      g.addEventListener("mouseenter", () => {
        const status = !c.in_program
          ? "Not in the Strep A program"
          : c.poct_start
            ? "Analyser since " + monthLabel(c.poct_start)
            : "Lab culture testing";
        tipBox.innerHTML = "<b>" + escapeHtml(c.name) + "</b> · " + escapeHtml(REGIONS[c.region_id].label) + "<br>" + status + (c.has_data ? "<br><i>Click to open its story</i>" : "");
        const r = svg.getBoundingClientRect();
        const vb = svg.viewBox.baseVal;
        tipBox.style.left = (x * r.width) / vb.width + "px";
        tipBox.style.top = (y * r.height) / vb.height + "px";
        tipBox.hidden = false;
      });
      g.addEventListener("mouseleave", () => (tipBox.hidden = true));
      const open = () => {
        if (!c.has_data) return;
        selectScope(c.id);
        document.getElementById("story").scrollIntoView({ behavior: "smooth" });
      };
      g.addEventListener("click", open);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      mapNodes[c.id] = g;
    });
    $("rolloutCount").textContent = WITH_ANALYSER.length;
    $("rolloutFrom").textContent = monthLabel(WITH_ANALYSER[0].poct_start);
    $("rolloutTo").textContent = monthLabel(WITH_ANALYSER[WITH_ANALYSER.length - 1].poct_start);
    const slider = $("mapSlider");
    slider.max = META.months.length - 1;
    slider.addEventListener("input", () => { stopPlay(); setMapMonth(+slider.value, false); });
    $("mapPlay").addEventListener("click", () => (playing ? stopPlay() : play()));
    setMapMonth(0, false);
  }

  function setMapMonth(i, flash) {
    mapIdx = i;
    const m = META.months[i];
    $("mapSlider").value = i;
    $("mapMonth").textContent = monthLabel(m);
    let on = 0;
    COMMS.forEach((c) => {
      const g = mapNodes[c.id];
      const isOn = c.in_program && c.poct_start && c.poct_start.slice(0, 7) <= m;
      const cls = !c.in_program ? "off" : isOn ? "on" : "lab";
      const was = g.classList.contains("on");
      g.classList.remove("off", "lab", "on");
      g.classList.add(cls);
      if (isOn) on++;
      if (flash && isOn && !was) {
        g.classList.remove("flash");
        void g.getBBox();
        g.classList.add("flash");
      }
    });
    $("mapOn").textContent = on;
  }
  function play() {
    if (mapIdx >= META.months.length - 1) setMapMonth(0, false);
    $("mapPlay").textContent = "Pause";
    playing = setInterval(() => {
      if (mapIdx >= META.months.length - 1) return stopPlay();
      setMapMonth(mapIdx + 1, true);
    }, 330);
  }
  function stopPlay() {
    clearInterval(playing);
    playing = null;
    $("mapPlay").textContent = "Play rollout";
  }

  // ---------- 3. scope selector -------------------------------------------
  function initSelect() {
    const sel = $("scopeSelect");
    const add = (parent, value, text) => {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = text;
      parent.appendChild(o);
    };
    add(sel, "ALL", "Whole program");
    const regionKeys = Object.keys(S).filter((k) => S[k].kind === "region");
    const rg = document.createElement("optgroup");
    rg.label = "Regions";
    regionKeys.forEach((k) => add(rg, k, S[k].label + " (" + S[k].jurisdiction + ")"));
    sel.appendChild(rg);
    regionKeys.forEach((rk) => {
      const og = document.createElement("optgroup");
      og.label = "Communities · " + S[rk].label;
      Object.values(S)
        .filter((s) => s.kind === "community" && s.region_id === rk)
        .sort((a, b) => a.label.localeCompare(b.label))
        .forEach((s) => add(og, s.key, s.label));
      sel.appendChild(og);
    });
    sel.addEventListener("change", () => selectScope(sel.value));
    document.querySelectorAll("[data-grain]").forEach((b) =>
      b.addEventListener("click", () => { state.grain = b.dataset.grain; renderAll(); }));
    document.querySelectorAll("[data-window]").forEach((b) =>
      b.addEventListener("click", () => { state.win = b.dataset.window; renderAll(); }));
  }

  function selectScope(key) {
    if (!S[key]) return;
    state.scope = key;
    // Communities roll up to quarters by default so small monthly counts stay safe.
    state.grain = S[key].kind === "community" ? "quarterly" : "monthly";
    Object.values(mapNodes).forEach((g) => g.classList.remove("sel"));
    if (mapNodes[key]) mapNodes[key].classList.add("sel");
    renderAll();
  }

  // ---------- 3. dashboard -------------------------------------------------
  function scopeSubtitle(sc) {
    if (sc.kind === "community") {
      const r = REGIONS[sc.region_id];
      const a = sc.poct_start ? "<b>Analyser on site since " + monthLabel(sc.poct_start) + "</b>" : "Lab culture testing (no analyser on site)";
      return escapeHtml(sc.clinic) + " · " + escapeHtml(r.label) + " · " + a;
    }
    if (sc.kind === "region") {
      const cs = COMMS.filter((c) => c.region_id === sc.key && c.has_data);
      const starts = cs.filter((c) => c.poct_start).map((c) => c.poct_start).sort();
      return cs.length + " communities in the program · " +
        (starts.length ? "<b>" + starts.length + " with an analyser</b>, arriving " + monthLabel(starts[0]) + (starts.length > 1 ? " to " + monthLabel(starts[starts.length - 1]) : "") : "lab culture testing only");
    }
    return PROGRAM.length + " communities in the program · <b>" + WITH_ANALYSER.length + " with an analyser</b>, arriving " +
      monthLabel(WITH_ANALYSER[0].poct_start) + " to " + monthLabel(WITH_ANALYSER[WITH_ANALYSER.length - 1].poct_start);
  }

  function compareWords(cur, ly, unit) {
    if (!isNum(cur) || !isNum(ly)) return "";
    const d = cur - ly;
    if (unit === "pts") {
      if (Math.abs(d) < 3) return "about the same";
      return (d > 0 ? "up " : "down ") + Math.abs(d) + " points";
    }
    const p = ly ? Math.round((100 * d) / ly) : 0;
    if (Math.abs(p) < 5) return "about the same";
    return (p > 0 ? "up " : "down ") + Math.abs(p) + "%";
  }

  function renderKpis(sc) {
    const w = sc.windows[state.win], ly = sc.windows[state.win + "_ly"];
    const lyName = state.win === "last3" ? "Sep–Nov 2024" : "Dec 2023–Nov 2024";
    const k = [];
    const split = isNum(w.poct) ? fmtCount(w.poct) + " on the analyser · " + fmtCount(w.lab) + " lab culture" : w.tests === "<5" ? "small numbers hidden" : "split hidden (small numbers)";
    k.push(["Tests", fmtCount(w.tests), "", split, "Same months last year (" + lyName + "): " + fmtCount(ly.tests) + (compareWords(w.tests, ly.tests) ? " · " + compareWords(w.tests, ly.tests) : ""), ""]);
    k.push(["Share positive", isNum(w.positivity) ? w.positivity : "–", isNum(w.positivity) ? "%" : "", fmtCount(w.positive) + " positive tests", "Same months last year: " + (isNum(ly.positivity) ? ly.positivity + "%" : "–") + (compareWords(w.positivity, ly.positivity, "pts") ? " · " + compareWords(w.positivity, ly.positivity, "pts") : ""), ""]);
    if (isNum(w.tat_poct_h)) {
      k.push(["Time to result", minutes(w.tat_poct_h), "min", "median on the analyser, swab to result", "Lab culture: " + (isNum(w.tat_lab_h) ? w.tat_lab_h + " h" : isNum(LAB_H) ? LAB_H + " h (whole program)" : "–"), "k-analyser"]);
    } else {
      k.push(["Time to result", isNum(w.tat_lab_h) ? w.tat_lab_h : "–", isNum(w.tat_lab_h) ? "h" : "", "median for lab culture, swab to result", "No analyser results in this period", ""]);
    }
    const t = w.ttt_all, tl = ly.ttt_all;
    k.push(["Positives treated same day", isNum(t.same_day_pct) ? t.same_day_pct : "–", isNum(t.same_day_pct) ? "%" : "", (isNum(t.same_day) ? fmtCount(t.same_day) + " of " + fmtCount(t.treated) + " treated positives" : "small numbers hidden"), "Same months last year: " + (isNum(tl.same_day_pct) ? tl.same_day_pct + "%" : "–") + (compareWords(t.same_day_pct, tl.same_day_pct, "pts") ? " · " + compareWords(t.same_day_pct, tl.same_day_pct, "pts") : ""), "k-treat"]);
    $("kpis").innerHTML = k.map(([h, v, u, sub, lyTxt, cls]) =>
      '<div class="kpi ' + cls + '"><h4>' + h + '</h4><div class="vrow"><div class="v" data-v="' + v + '">' + v + (u ? "<small>" + u + "</small>" : "") + '</div><button type="button" class="chk" aria-label="What this number went through" title="What this number went through"><span class="capsule"><i></i><i></i></span></button></div><div class="sub">' + sub + '</div><div class="ly">' + lyTxt + "</div></div>").join("");
    document.querySelectorAll(".kpi .chk").forEach((b, i) => {
      b.dataset.kpi = i;
      b.addEventListener("click", (e) => { e.stopPropagation(); openChecks(b); });
    });
    document.querySelectorAll(".kpi .v").forEach((n) => {
      const raw = n.dataset.v.replace(/,/g, "");
      if (/^\d+(\.\d+)?$/.test(raw)) {
        const target = +raw;
        const small = n.querySelector("small");
        const span = document.createElement("span");
        n.textContent = "";
        n.appendChild(span);
        if (small) n.appendChild(small);
        const t0 = performance.now();
        const dec = raw.includes(".") ? 1 : 0;
        (function f(t) {
          const kk = STILL ? 1 : Math.min(1, Math.max(0, t - t0) / 700);
          const e = 1 - Math.pow(1 - kk, 3);
          span.textContent = (target * e).toLocaleString("en-AU", { minimumFractionDigits: dec, maximumFractionDigits: dec });
          if (kk < 1) requestAnimationFrame(f);
        })(t0);
      }
    });
  }

  // Shared chart frame: x positions for periods, season bands, analyser markers.
  function chartFrame(container, height, periods, sc) {
    container.innerHTML = "";
    const W = Math.max(640, container.clientWidth || 900);
    const m = { l: 48, r: 48, t: 34, b: 30 };
    const svg = el("svg", { viewBox: "0 0 " + W + " " + height, role: "img" }, container);
    const iw = W - m.l - m.r, ih = height - m.t - m.b;
    const bw = iw / periods.length;
    const x = (i) => m.l + i * bw;
    const quarterly = periods[0].period.includes("Q");
    // seasonal bands
    const gs = el("g", { class: "season" }, svg);
    periods.forEach((p, i) => {
      const mm = quarterly ? null : +p.period.slice(5, 7);
      if ((quarterly && p.period.endsWith("Q3")) || (!quarterly && mm >= 7 && mm <= 9)) {
        el("rect", { x: x(i), y: m.t - 6, width: bw, height: ih + 6 }, gs);
      }
    });
    // x labels
    const gx = el("g", {}, svg);
    periods.forEach((p, i) => {
      let lab = null;
      if (quarterly) lab = p.period.endsWith("Q1") || i === 0 ? p.period.slice(0, 4) + " Q" + p.period.slice(6) : "Q" + p.period.slice(6);
      else if (p.period.endsWith("-01") || p.period.endsWith("-07")) lab = shortMonth(p.period);
      if (lab) {
        const t = el("text", { x: x(i) + bw / 2, y: height - 8, "text-anchor": "middle" }, gx);
        t.textContent = lab;
      }
    });
    // position of a date (YYYY-MM-DD) on the x axis
    const xOfDate = (d) => {
      const ym = d.slice(0, 7);
      if (!quarterly) {
        const i = periods.findIndex((p) => p.period === ym);
        return i < 0 ? null : x(i);
      }
      const q = ym.slice(0, 4) + "-Q" + (Math.floor((+ym.slice(5, 7) - 1) / 3) + 1);
      const i = periods.findIndex((p) => p.period === q);
      const within = (+ym.slice(5, 7) - 1) % 3;
      return i < 0 ? null : x(i) + (bw * within) / 3;
    };
    return { svg, W, H: height, m, iw, ih, bw, x, xOfDate, quarterly };
  }

  function drawMarkers(f, sc) {
    const g = el("g", {}, f.svg);
    if (sc.kind === "community" && sc.poct_start) {
      const xx = f.xOfDate(sc.poct_start);
      if (xx == null) return;
      const mg = el("g", { class: "marker" }, g);
      el("line", { x1: xx, x2: xx, y1: f.m.t - 14, y2: f.m.t + f.ih }, mg);
      const t = el("text", { x: xx + 6, y: f.m.t - 16 }, mg);
      t.textContent = "Analyser arrived · " + monthLabel(sc.poct_start);
    } else if (sc.kind === "region") {
      const starts = (sc.starts || []).map((s) => s.poct_start_date);
      const byX = {};
      starts.forEach((d) => { const xx = f.xOfDate(d); if (xx != null) byX[xx] = (byX[xx] || 0) + 1; });
      const xs = Object.keys(byX).map(Number).sort((a, b) => a - b);
      xs.forEach((xx, i) => {
        const mg = el("g", { class: "marker region" }, g);
        el("line", { x1: xx, x2: xx, y1: f.m.t - 8, y2: f.m.t + f.ih }, mg);
        const t = el("text", { x: xx + 4, y: f.m.t - 10 - (i % 2) * 12 }, mg);
        t.textContent = byX[xx] + (byX[xx] > 1 ? " analysers" : " analyser");
      });
    } else if (sc.kind === "all") {
      const x1 = f.xOfDate(WITH_ANALYSER[0].poct_start), x2 = f.xOfDate(WITH_ANALYSER[WITH_ANALYSER.length - 1].poct_start);
      const mg = el("g", { class: "marker" }, g);
      el("line", { x1, x2: x1, y1: f.m.t - 14, y2: f.m.t + f.ih }, mg);
      el("line", { x1: x2, x2, y1: f.m.t - 14, y2: f.m.t + f.ih }, mg);
      el("line", { x1, x2, y1: f.m.t - 14, y2: f.m.t - 14, style: "stroke-dasharray:none;opacity:.5" }, mg);
      const t = el("text", { x: x1 + 6, y: f.m.t - 19 }, mg);
      t.textContent = "Analysers arriving, " + monthLabel(WITH_ANALYSER[0].poct_start) + " to " + monthLabel(WITH_ANALYSER[WITH_ANALYSER.length - 1].poct_start);
    }
  }

  function hatchDefs(svg) {
    const defs = el("defs", {}, svg);
    const p = el("pattern", { id: "hatch", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("rect", { width: 6, height: 6, fill: "rgba(244,239,230,0.06)" }, p);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "rgba(244,239,230,0.45)", "stroke-width": 2 }, p);
  }

  function renderTestsChart(sc) {
    const periods = sc[state.grain];
    const f = chartFrame($("chartTests"), 320, periods, sc);
    hatchDefs(f.svg);
    const nums = periods.map((p) => (isNum(p.tests) ? p.tests : 0));
    const maxY = Math.max(5, ...nums) * 1.1;
    const y = (v) => f.m.t + f.ih - (v / maxY) * f.ih;
    const yP = (v) => f.m.t + f.ih - (v / 100) * f.ih;
    // grid + left axis
    const gg = el("g", { class: "grid" }, f.svg);
    const step = niceStep(maxY);
    for (let v = 0; v <= maxY; v += step) {
      el("line", { x1: f.m.l, x2: f.W - f.m.r, y1: y(v), y2: y(v) }, gg);
      const t = el("text", { x: f.m.l - 8, y: y(v) + 4, "text-anchor": "end" }, gg);
      t.textContent = v.toLocaleString("en-AU");
    }
    [0, 25, 50, 75, 100].forEach((v) => {
      const t = el("text", { x: f.W - f.m.r + 8, y: yP(v) + 4 }, gg);
      t.textContent = v + "%";
    });
    const lt = el("text", { x: f.m.l - 8, y: f.m.t - 22, "text-anchor": "end" }, gg);
    lt.textContent = "tests";
    const rt = el("text", { x: f.W - f.m.r + 8, y: f.m.t - 22 }, gg);
    rt.textContent = "positive";
    drawMarkers(f, sc);
    const gb = el("g", {}, f.svg);
    const pad = Math.max(1, f.bw * 0.16);
    const base = y(0);
    periods.forEach((p, i) => {
      const bx = f.x(i) + pad, bwid = f.bw - pad * 2;
      const op = isPartial(p.period) ? 0.45 : 1;
      if (p.tests === "<5") {
        el("rect", { x: bx, y: base - 8, width: bwid, height: 8, fill: "url(#hatch)" }, gb);
      } else if (isNum(p.tests) && p.tests > 0) {
        if (isNum(p.poct)) {
          const r1 = el("rect", { class: "bar", x: bx, y: base, width: bwid, height: 0, fill: "var(--analyser)", opacity: op }, gb);
          const r2 = el("rect", { class: "bar", x: bx, y: base, width: bwid, height: 0, fill: "var(--lab)", opacity: op }, gb);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            r1.setAttribute("y", y(p.poct)); r1.setAttribute("height", base - y(p.poct));
            r2.setAttribute("y", y(p.poct + p.lab)); r2.setAttribute("height", y(p.poct) - y(p.poct + p.lab));
          }));
        } else {
          const r = el("rect", { class: "bar", x: bx, y: base, width: bwid, height: 0, fill: "var(--mixed)", opacity: op }, gb);
          requestAnimationFrame(() => requestAnimationFrame(() => { r.setAttribute("y", y(p.tests)); r.setAttribute("height", base - y(p.tests)); }));
        }
        if (isPartial(p.period)) {
          el("rect", { x: bx, y: y(p.tests), width: bwid, height: base - y(p.tests), fill: "url(#hatch)" }, gb);
          const t = el("text", { x: f.x(i) + f.bw / 2, y: y(p.tests) - 6, "text-anchor": "middle", class: "partial-label" }, gb);
          t.textContent = "partial";
        }
      }
    });
    // positivity line (partial period left out)
    const pts = periods.map((p, i) => (isNum(p.positivity) && !isPartial(p.period) ? [f.x(i) + f.bw / 2, yP(p.positivity)] : null));
    let d = "", pen = false;
    pts.forEach((pt) => {
      if (!pt) { pen = false; return; }
      d += (pen ? "L" : "M") + pt[0].toFixed(1) + "," + pt[1].toFixed(1);
      pen = true;
    });
    const path = el("path", { d, class: "pos" }, f.svg);
    const len = path.getTotalLength ? path.getTotalLength() : 0;
    if (len) {
      path.style.strokeDasharray = len;
      path.style.strokeDashoffset = len;
      path.getBoundingClientRect();
      path.style.transition = "stroke-dashoffset 1.2s ease .3s";
      path.style.strokeDashoffset = 0;
    }
    if (f.bw > 14) pts.forEach((pt) => pt && el("circle", { cx: pt[0], cy: pt[1], r: 3, class: "pos" }, f.svg));
    // hover
    periods.forEach((p, i) => {
      const h = el("rect", { x: f.x(i), y: f.m.t - 6, width: f.bw, height: f.ih + 6, class: "hit" }, f.svg);
      h.addEventListener("mousemove", (e) => showTip(
        "<b>" + periodLabel(p.period) + (isPartial(p.period) ? " (partial: data to 15 Dec 2025)" : "") + "</b><br>" +
        "Tests: " + fmtCount(p.tests) + (isNum(p.poct) ? " (analyser " + fmtCount(p.poct) + ", lab " + fmtCount(p.lab) + ")" : p.tests === "<5" ? "" : " (split hidden: small numbers)") + "<br>" +
        "Share positive: " + (isNum(p.positivity) ? p.positivity + "%" : "hidden (small numbers)") + "<br>" +
        "Treated same day: " + (isNum(p.ttt_all.same_day_pct) ? p.ttt_all.same_day_pct + "% of treated positives" : "hidden (small numbers)"), e));
      h.addEventListener("mouseleave", hideTip);
    });
  }

  function niceStep(max) {
    const raw = max / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }

  function renderTreatChart(sc) {
    const periods = sc[state.grain];
    const f = chartFrame($("chartTreat"), 250, periods, sc);
    hatchDefs(f.svg);
    const y = (v) => f.m.t + f.ih - v * f.ih;
    const gg = el("g", { class: "grid" }, f.svg);
    [0, 0.5, 1].forEach((v) => {
      el("line", { x1: f.m.l, x2: f.W - f.m.r, y1: y(v), y2: y(v) }, gg);
      const t = el("text", { x: f.m.l - 8, y: y(v) + 4, "text-anchor": "end" }, gg);
      t.textContent = v * 100 + "%";
    });
    drawMarkers(f, sc);
    const gb = el("g", {}, f.svg);
    const pad = Math.max(1, f.bw * 0.12);
    periods.forEach((p, i) => {
      const t = p.ttt_all;
      const bx = f.x(i) + pad, bwid = f.bw - pad * 2;
      const op = isPartial(p.period) ? 0.45 : 1;
      const full = isNum(t.same_day) && isNum(t.treated) && t.treated > 0;
      const two = !full && t.two && isNum(t.two.same_day) && isNum(t.treated) && t.treated > 0;
      if (full || two) {
        const n = t.treated;
        let acc = 0;
        const segs = full
          ? [[t.same_day, "var(--d0)"], [t.d1_2, "var(--d12)"], [t.d3_plus, "var(--d3)"]]
          : [[t.two.same_day, "var(--d0)"], [t.two.later, "var(--dlater)"]];
        segs.forEach(([c, col]) => {
          const v = c / n;
          if (v <= 0) return;
          const r = el("rect", { class: "bar", x: bx, y: y(0), width: bwid, height: 0, fill: col, opacity: op }, gb);
          const top = y(acc + v), h = y(acc) - y(acc + v);
          requestAnimationFrame(() => requestAnimationFrame(() => { r.setAttribute("y", top); r.setAttribute("height", h); }));
          acc += v;
        });
      } else if (t.treated !== 0) {
        el("rect", { x: bx, y: y(1), width: bwid, height: f.ih, fill: "url(#hatch)", opacity: 0.35 }, gb);
      }
      const h = el("rect", { x: f.x(i), y: f.m.t - 6, width: f.bw, height: f.ih + 6, class: "hit" }, f.svg);
      h.addEventListener("mousemove", (e) => {
        const ok = isNum(t.same_day) && isNum(t.treated) && t.treated > 0;
        const ok2 = !ok && t.two && isNum(t.two.same_day) && isNum(t.treated) && t.treated > 0;
        const pc = (v) => Math.round((100 * v) / t.treated) + "%";
        showTip("<b>" + periodLabel(p.period) + (isPartial(p.period) ? " (partial)" : "") + "</b><br>Treated positives: " + fmtCount(t.treated) +
          (ok ? "<br>Same day: " + pc(t.same_day) + "<br>1–2 days later: " + pc(t.d1_2) + "<br>3+ days later: " + pc(t.d3_plus)
            : ok2 ? "<br>Same day: " + pc(t.two.same_day) + "<br>1 or more days later: " + pc(t.two.later) + "<br><i>1–2 and 3+ days merged: one was under 5</i>"
              : "<br>Split hidden (small numbers)"), e);
      });
      h.addEventListener("mouseleave", hideTip);
    });
  }

  function renderOwn(sc) {
    const box = $("ownPanel");
    const head = "<h3>Before and after the analyser</h3>";
    if (!sc.own || !sc.own.before) {
      box.innerHTML = head + "<p class='own-sub'>" + escapeHtml(scopeName(sc)) + (sc.kind === "community" ? " uses lab culture testing." : ": lab culture testing only.") + "</p>" +
        "<p class='own-empty'>There is no analyser here yet, so there is no before and after to show. The charts show lab testing over time.</p>";
      return;
    }
    const b = sc.own.before, a = sc.own.after;
    const row = (label, bv, av) => "<div class='metric'>" + label + "</div><div class='b'>" + bv + "</div><div class='arrow'>→</div><div class='a'>" + av + "</div>";
    const u = (t) => "<small style='font-size:.5em'>" + t + "</small>";
    const hrs = (v) => (isNum(v) ? (v < 2 ? minutes(v) + u(" min") : v + u(" h")) : "–");
    const pc = (v) => (isNum(v) ? v + u("%") : "–");
    const dd = (v) => (isNum(v) ? v + u(" days") : "–");
    const sub = sc.kind === "community"
      ? escapeHtml(sc.label) + " against its own past. Before: " + monthLabel(b.from) + " to " + monthLabel(b.to) + ". With analyser: " + monthLabel(a.from) + " to " + monthLabel(a.to) + "."
      : "The " + sc.own.communities + " communities with an analyser" + (sc.kind === "region" ? " in " + escapeHtml(sc.label) : "") + ", each against its own months before the analyser arrived (to Nov 2025). Pooled, not compared with each other.";
    box.innerHTML = head + "<p class='own-sub'>" + sub + "</p>" +
      "<div class='own-grid'><div class='hd'>Before</div><div></div><div class='hd'>With analyser</div>" +
      row("Median time to result", hrs(b.tat_lab_h), hrs(isNum(a.tat_poct_h) ? a.tat_poct_h : a.tat_lab_h)) +
      row("Treated positives treated the same day", pc(b.ttt_all.same_day_pct), pc(a.ttt_all.same_day_pct)) +
      row("Median days from visit to treatment", dd(b.ttt_all.median_days), dd(a.ttt_all.median_days)) +
      row("Share positive (should not change: the test finds infection, it does not prevent it)", pc(b.positivity), pc(a.positivity)) +
      "</div><p class='caveat small'>Before and after cover different lengths and seasons. Before the analyser, some same-day treatment was given before the lab result came back. A dash means small numbers. This shows what changed in these records, not proof of what caused it.</p>";
  }

  // ---------- 4. read-out ---------------------------------------------------
  let checks = [];
  function token(scKey, path, value, text) {
    const full = "scopes." + scKey + "." + path;
    checks.push({ path: full, text: text });
    return '<span class="num" title="' + escapeHtml(full + " = " + value) + '">' + escapeHtml(text) + '</span><span class="src">' + escapeHtml(path) + "</span>";
  }
  function resolve(path) {
    return path.split(".").reduce((o, k) => (o == null ? o : o[k]), D);
  }

  function buildMemo(sc) {
    checks = [];
    const wk = state.win, lk = wk + "_ly";
    const w = sc.windows[wk], ly = sc.windows[lk];
    const K = sc.key;
    const T = (wkey, path, fmt) => {
      const v = resolve("scopes." + K + ".windows." + wkey + "." + path);
      return token(K, "windows." + wkey + "." + path, v, fmt(v));
    };
    const cnt = (v) => fmtCount(v);
    const pct = (v) => v + "%";
    const min = (v) => minutes(v) + " minutes";
    const hrs = (v) => v + " hours";
    const period = monthLong(w.from).split(" ")[0] + " " + (w.from.slice(0, 4) !== w.to.slice(0, 4) ? w.from.slice(0, 4) + " " : "") + "to " + monthLong(w.to);
    const periodLy = monthLong(ly.from).split(" ")[0] + " " + (ly.from.slice(0, 4) !== ly.to.slice(0, 4) ? ly.from.slice(0, 4) + " " : "") + "to " + monthLong(ly.to);
    const who = sc.kind === "all" ? "the program's clinics" : sc.kind === "region" ? "clinics in " + sc.label : sc.clinic;
    const out = [];

    if (w.tests === "<5" || !isNum(w.tests) || w.tests === 0) {
      out.push("<p>From " + period + ", fewer than 5 Strep A tests were recorded at " + escapeHtml(who) + ". The details are not shown, to protect privacy.</p>");
    } else {
      let p1 = "From " + period + ", " + escapeHtml(who) + " ran " + T(wk, "tests", cnt) + " Strep A tests";
      if (isNum(w.poct) && w.poct > 0 && isNum(w.lab) && w.lab > 0) p1 += ": " + T(wk, "poct", cnt) + " on the clinic's own analyser and " + T(wk, "lab", cnt) + " by lab culture.";
      else if (isNum(w.poct) && w.poct > 0) p1 += ", all on the clinic's own analyser.";
      else if (isNum(w.lab) && w.lab > 0) p1 += ", all by lab culture.";
      else p1 += ".";
      if (isNum(ly.tests) || ly.tests === "<5") p1 += " In the same months a year earlier (" + periodLy + ") there were " + T(lk, "tests", cnt) + ". Visits dip every July to September, so we compare like months.";
      out.push("<p>" + p1 + "</p>");

      if (isNum(w.positivity)) {
        let p2 = T(wk, "positivity", pct) + " of tests with a valid result were positive";
        if (isNum(ly.positivity)) {
          const cw = compareWords(w.positivity, ly.positivity, "pts");
          p2 += ", compared with " + T(lk, "positivity", pct) + " a year earlier (" + (cw === "about the same" ? "about the same" : cw) + ")";
        }
        out.push("<p>" + p2 + ".</p>");
      } else {
        out.push("<p>The share of positive tests is not shown for this period because the numbers are small.</p>");
      }

      let p3 = "";
      if (isNum(w.tat_poct_h)) p3 += "Analyser results came back in a median of " + T(wk, "tat_poct_h", min) + ", within the same visit.";
      if (isNum(w.tat_lab_h)) p3 += (p3 ? " " : "") + "Lab culture results took a median of " + T(wk, "tat_lab_h", hrs) + ".";
      if (p3) out.push("<p>" + p3 + "</p>");

      const useP = isNum(w.ttt_poct.same_day_pct);
      const tk = useP ? "ttt_poct" : "ttt_all";
      const tt = w[tk], tl = ly[tk];
      if (isNum(tt.same_day_pct)) {
        let p4 = "Of the positive " + (useP ? "analyser " : "") + "results that were treated, " + T(wk, tk + ".same_day_pct", pct) + " were treated on the day of the test";
        if (isNum(tl.same_day_pct)) p4 += " (" + T(lk, tk + ".same_day_pct", pct) + " a year earlier)";
        p4 += ".";
        if (isNum(tt.d1_2_pct)) p4 += " " + T(wk, tk + ".d1_2_pct", pct) + " were treated one or two days later.";
        if (!useP) p4 += " With lab culture, same-day treatment is often given before the result is back.";
        out.push("<p>" + p4 + "</p>");
      } else {
        out.push("<p>Time to treatment is not shown for this period because the numbers are small.</p>");
      }
      if (isNum(w.pos_untreated) && w.pos_untreated > 0) {
        out.push("<p>" + T(wk, "pos_untreated", cnt) + " positive results have no treatment recorded in this period. It is worth checking whether treatment was given and not entered.</p>");
      }
      if (isNum(w.poct) && w.poct > 0) {
        out.push("<p class='next'><b>What is working:</b> results now come back within the visit. <b>Where to look next:</b> the step from a positive result to treatment. A question for the team: what helps people get treated on the same day, and what gets in the way for those treated a day or two later?</p>");
      } else {
        out.push("<p class='next'><b>What is working:</b> testing continues with lab culture. <b>A question for the team:</b> what would help positive results reach treatment sooner while results come from the lab?</p>");
      }
    }
    out.push("<p class='fine'>Synthetic data. Same-day duplicate visits removed; repeat results used; tests with no valid result left out of the share positive. December 2025 (half a month) is not included. Counts under 5 are hidden.</p>");
    return { html: out.join(""), period: period, periodLy: periodLy };
  }

  function approvalKey() {
    return "hnd-approval:" + state.scope + ":" + state.win + ":" + META.built_at;
  }

  function renderMemo(sc) {
    const memo = buildMemo(sc);
    $("memoTitle").textContent = sc.kind === "community" ? (sc.clinic.startsWith(sc.label) ? sc.clinic : sc.label + " · " + sc.clinic) : scopeName(sc);
    $("memoPeriod").textContent = memo.period + ", compared with " + memo.periodLy;
    $("memoBody").innerHTML = memo.html;
    // step 2: re-read every number from the data file and compare with the text
    const ok = checks.filter((c) => {
      const v = resolve(c.path);
      return v !== undefined && v !== null;
    }).length;
    $("checkText").textContent = ok + " of " + checks.length + " numbers traced to a field in the data file (hover a number, or tick 'Show where each number comes from').";
    renderApproval(ok === checks.length);
  }

  // ---------- actions review (Double Check: signal -> double check -> act) gate ---------------------------------
  // URL contract, both ways:
  //   out:  http://localhost:5187/?scope=C001&period=2025-09_2025-11&return=<this page>
  //   back: <this page>?scope=C001&period=2025-09_2025-11&trust=confirmed&trustBy=<name>&trustDate=<YYYY-MM-DD>
  const DOUBLE_CHECK_URL = "http://localhost:5187/";
  const periodOf = (win) => META.windows[win][0] + "_" + META.windows[win][1];
  const trustKey = (scope, win) => "hnd-trust:" + (scope || state.scope) + ":" + (win || state.win);
  function getTrust() {
    try { return JSON.parse(localStorage.getItem(trustKey()) || "null"); } catch (e) { return null; }
  }
  function setTrust(rec) {
    localStorage.setItem(trustKey(), JSON.stringify(rec));
    renderAll();
  }
  function clearTrust() {
    localStorage.removeItem(trustKey());
    localStorage.removeItem(approvalKey()); // an approval rests on the actions review
    renderAll();
  }
  function demoTrust() {
    if (getTrust()) return clearTrust();
    setTrust({ by: "Demo clinic manager", date: new Date().toISOString().slice(0, 10), demo: true });
  }
  function windowForPeriod(p) {
    if (!p) return null;
    for (const w of ["last3", "last12"]) if (periodOf(w) === p) return w;
    const m = p.slice(0, 7); // a single month, or the start of another range
    for (const w of ["last3", "last12"]) if (m >= META.windows[w][0] && m <= META.windows[w][1]) return w;
    return null;
  }
  function trustText(t) {
    return "Actions reviewed by " + t.by + " on " + t.date + (t.demo ? " (demo switch)" : "");
  }
  function renderTrust() {
    const t = getTrust();
    const ret = location.origin + location.pathname;
    $("checkLink").href = DOUBLE_CHECK_URL + "?scope=" + encodeURIComponent(state.scope) + "&period=" + periodOf(state.win) + "&return=" + encodeURIComponent(ret);
    $("trustOff").hidden = !!t;
    $("trustOn").hidden = !t;
    $("trustChip").classList.toggle("on", !!t);
    $("trustChip").querySelector(".capsule").classList.toggle("on", !!t);
    $("trustChipText").textContent = t ? "Actions reviewed" : "Signals not yet reviewed";
    if (t) $("trustOnText").textContent = trustText(t) + ".";
    $("trustStepText").textContent = t ? trustText(t) + "." : "Not yet: review this month's signals and actions in Double Check first.";
    document.querySelectorAll(".chk .capsule").forEach((c) => c.classList.toggle("on", !!t));
    return t;
  }

  let numbersTraced = false;
  function renderApproval(checked) {
    if (checked !== undefined) numbersTraced = checked;
    const trust = renderTrust();
    const saved = trust ? JSON.parse(localStorage.getItem(approvalKey()) || "null") : null;
    const steps = document.querySelectorAll("#steps li");
    steps.forEach((li) => li.classList.remove("done", "current"));
    if (trust) steps[0].classList.add("done"); else steps[0].classList.add("current");
    steps[1].classList.add("done");
    if (numbersTraced) steps[2].classList.add("done");
    const stamp = $("stamp");
    const box = $("approveBox");
    box.classList.toggle("locked", !trust);
    box.querySelectorAll("input, select").forEach((i) => (i.disabled = !trust));
    if (saved) {
      steps[3].classList.add("done");
      steps[4].classList.add("done");
      stamp.textContent = "Approved";
      stamp.classList.add("approved");
      box.hidden = true;
      $("approvedBox").hidden = false;
      $("approvedText").textContent = "Approved by " + saved.name + ", " + saved.role + ", on " + saved.at + ". " + trustText(trust) + ". For this community, this period and this data extract only.";
    } else {
      if (trust) steps[3].classList.add("current");
      stamp.textContent = "Draft";
      stamp.classList.remove("approved");
      box.hidden = false;
      $("approvedBox").hidden = true;
      $("approver").value = "";
      $("approveTick").checked = false;
      $("approveBtn").disabled = true;
    }
  }

  // ---------- "checked" badges on the headline numbers -------------------------
  function checkItems(kpi, w) {
    const c = w.checks, f = fmtCount;
    if (kpi === 0) return ["Tests", [
      "Same-day duplicate visits removed: <b>" + f(c.dup_tests_removed) + "</b>",
      "Resent analyser (HL7) messages merged, each result counted once: <b>" + f(c.resent_merged) + "</b>",
      "Every analyser result matched to the clinic record: sample, device, operator and result agree",
      "Analyser outage visits, counted as the lab tests they were: <b>" + f(c.outage_visits) + "</b>",
    ]];
    if (kpi === 1) return ["Share positive", [
      "Repeat result used where the first analyser run failed: <b>" + f(c.repeat_used) + "</b> tests",
      "Tests with no valid analyser result, left out of the share: <b>" + f(c.no_valid_excluded) + "</b>",
      "Analyser and lab culture both done: <b>" + f(c.cultured) + "</b>" + (isNum(c.agree_pct) ? ", <b>" + c.agree_pct + "%</b> agree" : isNum(c.cultured) && c.cultured > 0 ? ", fewer than 5 disagree or too few to show a share" : ""),
    ]];
    if (kpi === 2) return ["Time to result", [
      "Grouped by clinic local date, not UTC: <b>" + f(c.utc_shift_runs) + "</b> analyser runs would otherwise land on the wrong day",
      "Hours from swab to result; no impossible values (analyser 0.4–1.5 h, lab 48–120 h)",
      "Kept separate from time to treatment",
    ]];
    return ["Positives treated same day", [
      "Only positive tests with a treatment recorded are counted",
      "Days to treatment agree with the visit and treatment dates",
      "Positive analyser results treated 1–2 days after the visit: <b>" + f(c.treated_later) + "</b>",
      "Lab culture same-day treatment is often given before the result is back",
    ]];
  }
  function openChecks(btn) {
    const pop = $("chkPop");
    const sc = S[state.scope], w = sc.windows[state.win];
    const [title, items] = checkItems(+btn.dataset.kpi, w);
    const t = getTrust();
    pop.innerHTML = "<h5>" + title + ": checked twice</h5><p class='sub'>" + escapeHtml(scopeName(sc)) + ", " + monthLabel(w.from) + " to " + monthLabel(w.to) + ". Counts under 5 show as &lt;5.</p>" +
      "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>" +
      "<div class='person" + (t ? " on" : "") + "'><span class='capsule" + (t ? " on" : "") + "'><i></i><i></i></span>" +
      (t ? escapeHtml(trustText(t)) : "Data fixes done automatically. This month's actions are not yet reviewed in Double Check.") + "</div>";
    pop.hidden = false;
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.min(r.left, window.innerWidth - 360) + window.scrollX + "px";
    pop.style.top = r.bottom + 8 + window.scrollY + "px";
  }

  function initApproval() {
    const upd = () => ($("approveBtn").disabled = !($("approver").value.trim() && $("approveTick").checked));
    $("approver").addEventListener("input", upd);
    $("approveTick").addEventListener("change", upd);
    $("approveBtn").addEventListener("click", () => {
      const rec = { name: $("approver").value.trim(), role: $("approverRole").value, at: new Date().toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) };
      localStorage.setItem(approvalKey(), JSON.stringify(rec));
      renderApproval();
    });
    $("withdrawBtn").addEventListener("click", () => { localStorage.removeItem(approvalKey()); renderApproval(); });
    $("demoTrust").addEventListener("click", demoTrust);
    $("undoTrust").addEventListener("click", clearTrust);
    document.addEventListener("click", (e) => { if (!$("chkPop").contains(e.target)) $("chkPop").hidden = true; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("chkPop").hidden = true; });
    $("printBtn").addEventListener("click", () => window.print());
    $("copyBtn").addEventListener("click", () => {
      const text = $("memoTitle").textContent + "\n" + $("memoPeriod").textContent + "\n\n" +
        Array.from($("memoBody").querySelectorAll("p")).map((p) => p.innerText.replace(/\s+/g, " ").trim()).join("\n\n") + "\n\n" + $("approvedText").textContent;
      navigator.clipboard && navigator.clipboard.writeText(text);
      $("copyBtn").textContent = "Copied";
      setTimeout(() => ($("copyBtn").textContent = "Copy text"), 1500);
    });
    $("showSrc").addEventListener("change", (e) => $("memo").classList.toggle("show-src", e.target.checked));
  }

  // ---------- render all ------------------------------------------------------
  function renderAll() {
    const sc = S[state.scope];
    $("scopeSelect").value = state.scope;
    $("scopeChip").textContent = scopeName(sc);
    $("scopeTitle").textContent = scopeName(sc);
    $("scopeSub").innerHTML = scopeSubtitle(sc);
    document.querySelectorAll("[data-grain]").forEach((b) => b.classList.toggle("on", b.dataset.grain === state.grain));
    document.querySelectorAll("[data-window]").forEach((b) => b.classList.toggle("on", b.dataset.window === state.win));
    renderKpis(sc);
    renderTestsChart(sc);
    renderTreatChart(sc);
    renderOwn(sc);
    renderMemo(sc);
  }

  // ---------- boot --------------------------------------------------------------
  function boot() {
    document.querySelectorAll('[data-count="labH"]').forEach((n) => countUp(n, LAB_H, 0, 1400));
    document.querySelectorAll('[data-count="poctMin"]').forEach((n) => countUp(n, minutes(POCT_H), 0, 900));
    initHero();
    initMap();
    initSelect();
    initApproval();
    // Optional URL settings for demos and screenshots: ?scope=C001&map=end
    const q = new URLSearchParams(location.search);
    const qWin = windowForPeriod(q.get("period"));
    const qScope = q.get("scope") && S[q.get("scope")] ? q.get("scope") : null;
    // Return link from Double Check: ?scope=..&period=..&trust=confirmed&trustBy=..&trustDate=YYYY-MM-DD
    if (q.get("trust") === "confirmed") {
      const by = (q.get("trustBy") || "").replace(/[^\p{L}\p{N} .,'-]/gu, "").trim().slice(0, 60) || "a named person";
      const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get("trustDate") || "") ? q.get("trustDate") : new Date().toISOString().slice(0, 10);
      localStorage.setItem(trustKey(qScope || "ALL", qWin || "last3"), JSON.stringify({ by, date }));
      ["trust", "trustBy", "trustDate"].forEach((k) => q.delete(k));
      history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + "#readout");
      setTimeout(() => $("readout").scrollIntoView(), 300);
    }
    if (qWin) state.win = qWin;
    if (qScope) selectScope(qScope);
    else renderAll();
    if (STILL) document.documentElement.classList.add("still");
    // ?from=story starts the page at that section (screenshots only).
    if (q.get("from")) {
      const order = ["clock", "rollout", "story", "readout"];
      order.slice(0, Math.max(0, order.indexOf(q.get("from")))).forEach((id) => ($(id).style.display = "none"));
    }
    if (q.get("map") === "end") { setMapMonth(META.months.length - 1, false); $("rollout").dataset.played = "1"; }
    $("buildInfo").textContent = "Data built " + META.built_at + " from the synthetic dataset; program data runs to " + META.data_end + ".";
    setTimeout(runRace, STILL ? 0 : 900);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting && en.target.id === "rollout" && !en.target.dataset.played) {
          en.target.dataset.played = "1";
          setTimeout(play, 400);
        }
      });
    }, { threshold: 0.45 });
    io.observe($("rollout"));
    // Demo keys: 1-4 jump to sections, P plays the rollout, R replays the clock.
    document.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      const ids = { 1: "clock", 2: "rollout", 3: "story", 4: "readout" };
      if (ids[e.key]) document.getElementById(ids[e.key]).scrollIntoView({ behavior: "smooth" });
      else if (e.key === "p" || e.key === "P") { document.getElementById("rollout").scrollIntoView({ behavior: "smooth" }); stopPlay(); setMapMonth(0, false); setTimeout(play, 500); }
      else if (e.key === "t" || e.key === "T") demoTrust();
      else if (e.key === "r" || e.key === "R") { document.getElementById("clock").scrollIntoView({ behavior: "smooth" }); runRace(); }
    });
    let rz;
    window.addEventListener("resize", () => {
      clearTimeout(rz);
      rz = setTimeout(() => { const sc = S[state.scope]; renderTestsChart(sc); renderTreatChart(sc); }, 200);
    });
  }
  boot();
})();
