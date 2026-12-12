// Silver views: "Did the analyser help?" and "Can we trust the data?".
// Uses helpers defined in index.html (el, S, $, showTip, hideTip, frame, render, byId, MONTHS).
"use strict";
(function () {
  const SV = window.SILVER;
  const f1 = x => (x == null ? "–" : (+x).toFixed(1));
  const f2 = x => (x == null ? "–" : (+x).toFixed(2));
  const p0 = x => (x == null ? "–" : Math.round(x) + "%");
  const ym = s => monthName(s);
  const range = (a, b) => (a === b ? ym(a) : `${ym(a)} to ${ym(b)}`);

  // ---------- tabs ----------
  window.TAB = new URLSearchParams(location.hash.slice(1)).get("tab") || "overview";
  function setTab(t) {
    window.TAB = t;
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
    document.querySelectorAll(".tabs button").forEach(b => { $("tab-" + b.dataset.tab).hidden = b.dataset.tab !== t; });
    $("period-wrap").hidden = !(t === "overview" || t === "report");
    $("area").parentElement.hidden = t === "live";
    render();
  }
  window.setTab = setTab;
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  window.addEventListener("hashchange", () => setTab(window.TAB));
  function openCommunity(id) { $("area").value = id; $("period").value = "all"; setTab("overview"); window.scrollTo(0, 0); }

  window.renderSilver = function (area) {
    if (window.TAB === "impact") renderImpact(area);
    if (window.TAB === "trust") renderTrust(area);
  };

  // ---------- small building blocks ----------
  const card = (title, sub) => { const c = el("section", { class: "card" }); if (title) c.append(el("h2", {}, title)); if (sub) c.append(el("p", { class: "sub" }, sub)); return c; };
  const verdict = (kind, text) => el("span", { class: "verdict v-" + kind }, text);
  function tileBox(label, before, after, note) {
    const t = el("div", { class: "card tile" });
    t.append(el("div", { class: "label" }, label));
    const v = el("div", { class: "big" }); v.append(document.createTextNode(before), el("span", { class: "arrow" }, "→"), document.createTextNode(after));
    t.append(v);
    if (note) t.append(el("div", { class: "delta" }, note));
    return t;
  }
  function legend(items) { const l = el("div", { class: "legend" }); items.forEach(([c, t, dashed]) => { const s = el("span"); const i = el("i"); i.style.background = c; if (dashed) { i.style.height = "2px"; i.style.verticalAlign = "3px"; i.style.width = "14px"; } s.append(i, document.createTextNode(t)); l.append(s); }); return l; }

  function xyFrame(container, o) {
    const W = Math.max(320, container.clientWidth || 600), H = o.H || 210, L = o.L || 40, R = o.R || 14, T = 12, B = o.B || (o.xTitle ? 40 : 30);
    const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.label || "" });
    const pw = W - L - R, ph = H - T - B;
    const x = v => L + (o.xLog ? (Math.log(v) - Math.log(o.xMin)) / (Math.log(o.xMax) - Math.log(o.xMin)) : (v - o.xMin) / (o.xMax - o.xMin)) * pw;
    const y = v => T + ph - (v / o.yMax) * ph;
    const g = S("g", { class: "axis" });
    if (!o.noY) for (let k = 0; k <= (o.nTicks || 4); k++) {
      const v = o.yMax * k / (o.nTicks || 4), yy = y(v);
      g.append(S("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: k ? "var(--grid)" : "var(--axis)", "stroke-width": 1 }));
      const t = S("text", { x: L - 6, y: yy + 4, "text-anchor": "end" }); t.textContent = o.yFmt(v); g.append(t);
    }
    (o.xTicks || []).forEach(tk => { const t = S("text", { x: x(tk.v), y: H - (o.xTitle ? 20 : 10), "text-anchor": "middle" }); t.textContent = tk.label; g.append(t); });
    if (o.xTitle) { const t = S("text", { x: L + pw / 2, y: H - 2, "text-anchor": "middle" }); t.textContent = o.xTitle; g.append(t); }
    svg.append(g);
    container.replaceChildren(svg);
    return { svg, x, y, L, R, T, W, H, ph, pw };
  }
  function refLine(f, xv, label) {
    const X = f.x(xv);
    f.svg.append(S("line", { x1: X, x2: X, y1: f.T, y2: f.T + f.ph, stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
    const t = S("text", { x: X + 4, y: f.T + 10, fill: "var(--text-secondary)", "font-size": 11 }); t.textContent = label; f.svg.append(t);
  }
  function pathFor(f, pts) { let d = "", on = false; pts.forEach(([xv, yv]) => { if (yv == null) { on = false; return; } d += (on ? "L" : "M") + f.x(xv) + "," + f.y(yv); on = true; }); return d; }
  function line(f, pts, color, dashed) {
    f.svg.append(S("path", { d: pathFor(f, pts), fill: "none", stroke: color, "stroke-width": dashed ? 1.5 : 2, "stroke-dasharray": dashed ? "6 4" : "none", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }
  function crosshair(f, xs, tipFor) {
    const cross = S("line", { y1: f.T, y2: f.T + f.ph, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" });
    const hit = S("rect", { x: f.L, y: f.T, width: f.pw, height: f.ph, fill: "transparent", tabindex: 0 });
    f.svg.append(cross, hit);
    let cur = xs.length - 1;
    const at = (j, e) => { j = Math.max(0, Math.min(xs.length - 1, j)); cur = j; const X = f.x(xs[j]); cross.setAttribute("x1", X); cross.setAttribute("x2", X); cross.setAttribute("visibility", "visible"); const [title, rows] = tipFor(j); showTip(e, title, rows); };
    const nearest = sx => { let best = 0; xs.forEach((v, j) => { if (Math.abs(f.x(v) - sx) < Math.abs(f.x(xs[best]) - sx)) best = j; }); return best; };
    hit.addEventListener("pointermove", e => { const r = f.svg.getBoundingClientRect(); at(nearest((e.clientX - r.left) * (f.W / r.width)), e); });
    const off = () => { hideTip(); cross.setAttribute("visibility", "hidden"); };
    hit.addEventListener("pointerleave", off); hit.addEventListener("blur", off);
    hit.addEventListener("keydown", e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const bb = hit.getBoundingClientRect(); const j = cur + (e.key === "ArrowLeft" ? -1 : 1); at(j, { clientX: bb.left + (f.x(xs[Math.max(0, Math.min(xs.length - 1, j))]) - f.L) * bb.width / f.pw, clientY: bb.top }); e.preventDefault(); } });
  }

  // =====================================================================
  // DID THE ANALYSER HELP?
  // =====================================================================
  function renderImpact(area) {
    const I = SV.impact, A = SV.arf, root = $("tab-impact");
    root.replaceChildren();
    const b = I.pooled_before, a = I.pooled_after;

    // plain-English summary
    const sum = card("What this shows");
    const rrr = A.rrr;
    sum.append(
      el("p", { class: "lead" }, `In the ${I.communities} communities that got the point-of-care analyser, positive Strep A results were treated ${f2(a.avg_days)} days after the test on average once it arrived, compared with ${f2(b.avg_days)} days before. Same-day treatment rose from ${p0(b.same_pct)} to ${p0(a.same_pct)}.`),
      el("p", {}, `Over the same months, the ${I.comparison_communities.length} program communities still sending every swab to the lab hardly changed (${f2(I.ctrl_before.avg_days)} to ${f2(I.ctrl_after.avg_days)} days). So the faster treatment is not just a change over time.`),
      el("p", {}, `We cannot yet say whether this lowered rheumatic fever (ARF). There were ${A.before} ARF episodes in the 12 months before the analyser arrived and ${A.after} in the 12 months after. Compared with communities without it, that fits anything from a ${Math.round(100 * (1 - rrr.lo))}% fall to a ${Math.round(100 * (rrr.hi - 1))}% rise.`));
    root.append(sum);

    const tiles = el("section", { class: "tiles", style: "margin-top:12px" });
    tiles.append(
      tileBox("Days from positive test to treatment", f2(b.avg_days), f2(a.avg_days), `${Math.abs(I.days_diff.diff).toFixed(1)} days faster (95% CI ${Math.abs(I.days_diff.hi).toFixed(1)} to ${Math.abs(I.days_diff.lo).toFixed(1)})`),
      tileBox("Positives treated the same day", p0(b.same_pct), p0(a.same_pct), `${fmtInt(b.treated)} treated before, ${fmtInt(a.treated)} after`),
      tileBox("Positives with any treatment recorded", p0(b.treated_pct), p0(a.treated_pct), `${fmtInt(b.pos)} positives before, ${fmtInt(a.pos)} after`),
      tileBox("Comparison: still on lab testing, same months", f2(I.ctrl_before.avg_days), f2(I.ctrl_after.avg_days), "days from positive test to treatment"));
    root.append(tiles);

    const g = el("div", { class: "grid2" });
    // event study
    const ev = card("Days to treatment, by months since the analyser arrived", "Each community is lined up on its own start date. The comparison line shows the communities still on lab testing over the same calendar months.");
    ev.append(legend([["var(--series-1)", "Communities getting the analyser"], ["var(--series-2)", "Comparison: still on lab testing"]]));
    const evBox = el("div"); ev.append(evBox);
    ev.append(el("p", { class: "note" }, "Month 0 is the first month with the analyser. Months with fewer than 5 treated positives are left out. Hover or use the arrow keys for each month's numbers."));
    const left = el("div", { class: "charts" }); left.append(ev);

    // ARF forest plot
    const arf = card("Rheumatic fever (ARF): too early to tell");
    arf.append(el("p", {}, ""), verdict("none", "No clear change: we do not claim one"));
    const fpBox = el("div", { style: "margin-top:8px" }); arf.append(fpBox);
    const why = el("ul", { class: "note" });
    [`Compares the 12 months before and after each start date, in the ${A.communities} communities with a full year of data after the analyser arrived (${A.excluded_late_start} started too late to include).`,
      `ARF is rare and can follow an infection by weeks, and the analyser has only run for one to two years. A real effect could be too small to see yet.`,
      `Only ${A.linked_to_program_visit} of ${fmtInt(A.arf_in_program_communities_2023_25)} ARF episodes in program communities since 2023 link back to a program visit, so most ARF never touched the program.`,
      `More testing can also find more ARF at first, which would hide a fall.`].forEach(t => why.append(el("li", {}, t)));
    arf.append(why);
    left.append(arf);
    g.append(left);

    // dumbbell per community
    const db = card("Each community, before and after", "In the order the analyser arrived, not ranked. Days from positive test to treatment, on average.");
    db.append(legend([["var(--series-2)", "Before (lab)"], ["var(--series-1)", "After (analyser)"]]));
    const dbBox = el("div", { class: "scroll" }); db.append(dbBox);
    g.append(db);
    root.append(g);

    // programs
    const pr = card("The modelled programs", "Each program's regions, 3 years before and after it started, against remote regions without a program of the same aim (difference in differences).");
    const t = el("table", { class: "rows" });
    const hr = el("tr"); ["Program", "Regions", "Measure", "Program regions", "Comparison regions", "Difference (95% CI)", "Verdict"].forEach((h, i) => hr.append(el("th", { class: i >= 3 && i <= 5 ? "num" : "" }, h))); t.append(hr);
    SV.programs.forEach(p => {
      const r = el("tr");
      const reporting = p.aim === "reporting";
      const fmt = v => (p.aim === "adherence" ? f1(v) + "%" : f1(v));
      const eff = p.aim === "adherence" ? `${p.effect > 0 ? "+" : ""}${f1(p.effect)} pts (${f1(p.lo)} to ${f1(p.hi)})` : `${p.effect > 0 ? "+" : ""}${p.effect}% (${p.lo}% to ${p.hi}%)`;
      const v = reporting ? verdict("warn", "Reporting change, not disease") : p.clear ? (p.effect > 0 === (p.aim === "adherence") ? verdict("good", "Clear improvement") : verdict("bad", "Clear worsening")) : verdict("none", "No clear change");
      [p.name + ` (from ${p.start.slice(0, 4)}${p.end ? " to " + p.end.slice(0, 4) : ""})`, p.region_names.join(", "), p.measure, `${fmt(p.program_before)} → ${fmt(p.program_after)}`, `${fmt(p.others_before)} → ${fmt(p.others_after)}`, eff]
        .forEach((x, i) => r.append(el("td", { class: i >= 3 ? "num" : "" }, x)));
      const td = el("td"); td.append(v); r.append(td); t.append(r);
    });
    pr.append(t);
    pr.append(el("p", { class: "note" }, "The 2015 jump in WA is notification starting, not more disease, so it must not be read as an outbreak or used to judge other programs. Incidence rates are per 100,000 people a year (all ages)."));
    root.append(el("div", { style: "margin-top:12px" }, null)); root.lastChild.append(pr);

    // draw charts after layout
    requestAnimationFrame(() => { drawEvent(evBox, I.event); drawForest(fpBox, A); drawDumbbell(dbBox, I.per_community.slice().sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)), area); });
  }

  function drawEvent(box, ev) {
    const ok = e => e.n >= 5;
    const yMax = Math.ceil(Math.max(...ev.map(e => Math.max(ok(e) ? e.avg_days : 0, e.ctrl_avg_days || 0))));
    const f = xyFrame(box, { xMin: -12.5, xMax: 12.5, yMax, yFmt: v => String(v), nTicks: yMax, label: "Average days to treatment by month since the analyser arrived",
      xTicks: [-12, -6, 0, 6, 12].map(v => ({ v, label: v === 0 ? "0" : (v > 0 ? "+" : "") + v })), xTitle: "Months since the analyser arrived" });
    refLine(f, -0.5, "Analyser arrives");
    line(f, ev.map(e => [e.k, e.ctrl_n >= 5 ? e.ctrl_avg_days : null]), "var(--series-2)");
    line(f, ev.map(e => [e.k, ok(e) ? e.avg_days : null]), "var(--series-1)");
    crosshair(f, ev.map(e => e.k), j => { const e = ev[j]; return [`Month ${e.k > 0 ? "+" : ""}${e.k}`, [["var(--series-1)", `analyser communities (${e.n} treated)`, ok(e) ? f2(e.avg_days) + " days" : "–"], ["var(--series-2)", `comparison (${e.ctrl_n} treated)`, f2(e.ctrl_avg_days) + " days"]]]; });
  }

  function drawForest(box, A) {
    const rows = [["Analyser communities: after vs before", A.rr_poct, `${A.before} → ${A.after} episodes`],
      ["Comparison communities, same months", A.rr_ctrl, `${A.ctrl_before} → ${A.ctrl_after} episodes (average window)`],
      ["Difference between the two", A.rrr, "ratio of the two ratios"]];
    const H = rows.length * 34 + 34, f = xyFrame(box, { xMin: 0.5, xMax: 2, xLog: true, yMax: 1, H, L: 36, R: 36, noY: true, B: 26, label: "ARF rate ratios with 95% confidence intervals",
      xTicks: [0.5, 0.75, 1, 1.5, 2].map(v => ({ v, label: v === 1 ? "no change" : (v < 1 ? `${Math.round(100 * (1 - v))}% fewer` : `${Math.round(100 * (v - 1))}% more`) })) });
    const X1 = f.x(1);
    f.svg.append(S("line", { x1: X1, x2: X1, y1: f.T, y2: f.T + f.ph, stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
    rows.forEach(([label, r, note], i) => {
      const yy = f.T + 12 + i * 34;
      const t = S("text", { x: 2, y: yy - 2, fill: "var(--text-primary)", "font-size": 12 }); t.textContent = label; f.svg.append(t);
      const cy = yy + 10;
      const gg = S("g", { tabindex: 0 });
      gg.append(S("line", { x1: f.x(Math.max(0.5, r.lo)), x2: f.x(Math.min(2, r.hi)), y1: cy, y2: cy, stroke: i === 2 ? "var(--text-primary)" : "var(--series-1)", "stroke-width": 2, "stroke-linecap": "round" }));
      gg.append(S("circle", { cx: f.x(r.rr), cy, r: 5, fill: i === 2 ? "var(--text-primary)" : "var(--series-1)", stroke: "var(--surface-1)", "stroke-width": 2 }));
      gg.append(S("rect", { x: f.L, y: cy - 12, width: f.pw, height: 24, fill: "transparent" }));
      const tipRows = [[null, "rate ratio", f2(r.rr)], [null, "95% CI", `${f2(r.lo)} to ${f2(r.hi)}`], [null, "", note]];
      gg.addEventListener("pointermove", e => showTip(e, label, tipRows)); gg.addEventListener("pointerleave", hideTip);
      gg.addEventListener("focus", () => { const bb = gg.getBoundingClientRect(); showTip({ clientX: bb.left + bb.width / 2, clientY: bb.top }, label, tipRows); }); gg.addEventListener("blur", hideTip);
      f.svg.append(gg);
    });
  }

  function drawDumbbell(box, rows, area) {
    const W = Math.max(320, box.clientWidth || 480), rh = 17, T = 6, L = 120, R = 40, H = T + rows.length * rh + 26;
    const max = Math.ceil(Math.max(...rows.map(r => Math.max(r.before.avg_days || 0, r.after.avg_days || 0))));
    const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Days to treatment before and after, per community" });
    const x = v => L + (v / max) * (W - L - R);
    const g = S("g", { class: "axis" });
    for (let v = 0; v <= max; v++) { g.append(S("line", { x1: x(v), x2: x(v), y1: T, y2: H - 22, stroke: v ? "var(--grid)" : "var(--axis)" })); const t = S("text", { x: x(v), y: H - 8, "text-anchor": "middle" }); t.textContent = v + (v === max ? " days" : ""); g.append(t); }
    svg.append(g);
    rows.forEach((r, i) => {
      const cy = T + i * rh + rh / 2, sel = area && area.id === r.id;
      const gg = S("g", { tabindex: 0 });
      if (sel) gg.append(S("rect", { x: 0, y: cy - rh / 2, width: W, height: rh, fill: "var(--accent-wash)" }));
      const t = S("text", { x: L - 8, y: cy + 4, "text-anchor": "end", fill: "var(--text-primary)", "font-size": 11, "font-weight": sel ? 700 : 400 }); t.textContent = r.name; gg.append(t);
      const bd = r.before.treated >= 5 ? r.before.avg_days : null, ad = r.after.treated >= 5 ? r.after.avg_days : null;
      if (bd != null && ad != null) gg.append(S("line", { x1: x(bd), x2: x(ad), y1: cy, y2: cy, stroke: "var(--axis)", "stroke-width": 2 }));
      if (bd != null) gg.append(S("circle", { cx: x(bd), cy, r: 4.5, fill: "var(--series-2)", stroke: "var(--surface-1)", "stroke-width": 2 }));
      if (ad != null) gg.append(S("circle", { cx: x(ad), cy, r: 4.5, fill: "var(--series-1)", stroke: "var(--surface-1)", "stroke-width": 2 }));
      gg.append(S("rect", { x: 0, y: cy - rh / 2, width: W, height: rh, fill: "transparent" }));
      const tipRows = [["var(--series-2)", `before (${r.before.treated} treated)`, bd == null ? "too few" : f2(bd) + " days"], ["var(--series-1)", `after (${r.after.treated} treated)`, ad == null ? "too few" : f2(ad) + " days"], [null, "analyser from", longDate(r.start)]];
      gg.addEventListener("pointermove", e => showTip(e, r.name, tipRows)); gg.addEventListener("pointerleave", hideTip);
      gg.addEventListener("focus", () => { const bb = gg.getBoundingClientRect(); showTip({ clientX: bb.right - 60, clientY: bb.top }, r.name, tipRows); }); gg.addEventListener("blur", hideTip);
      gg.addEventListener("click", () => openCommunity(r.id)); gg.style.cursor = "pointer";
      svg.append(gg);
    });
    box.replaceChildren(svg);
  }

  // =====================================================================
  // CAN WE TRUST THE DATA?
  // =====================================================================
  function renderTrust(area) {
    const T = SV.trust, root = $("tab-trust"); root.replaceChildren();
    const h = T.hl7, ag = T.agreement;

    const top = el("div", { class: "grid2", style: "margin-top:0" });
    const chk = card("Checks on the data");
    const ul = el("ul", { class: "checks", style: "margin-top:8px" });
    const item = (ok, text) => { const li = el("li"); const ic = el("span", { class: "ic", "aria-label": ok ? "passed" : "needs care" }, ok ? "✓" : "!"); ic.style.color = ok ? "var(--good-text)" : "#b26a00"; li.append(ic, el("span", {}, text)); ul.append(li); };
    item(true, `We parsed the raw analyser feed (HL7) ourselves. ${fmtInt(h.matched)} of ${fmtInt(h.csv_runs)} results match the CSV exactly: same result, Ct value and device.`);
    item(false, `${h.duplicates} messages in the feed were sent twice (exact copies, from ${h.duplicate_clinics} analysers). We count each result once. A live feed must do the same, or it double-counts.`);
    item(true, `When the same swab also went to the lab (${fmtInt(ag.paired)} tests), the analyser found ${ag.sensitivity.p}% of lab positives (95% CI ${ag.sensitivity.lo} to ${ag.sensitivity.hi}) and agreed on ${ag.specificity.p}% of lab negatives (${ag.specificity.lo} to ${ag.specificity.hi}).`);
    item(false, `Analyser times are in UTC. ${fmtInt(h.utc_date_differs)} results (${Math.round(100 * h.utc_date_differs / h.matched)}%) fall on a different date in UTC than at the clinic, so we group by clinic local time.`);
    item(true, `Results reach the system a median of ${h.delay_median_s} seconds after the test. ${h.delay_over_5min_pct}% take over 5 minutes and none take over 30, so a live view should wait 30 minutes before calling a day complete.`);
    item(true, `Swabs not collected to protocol (${fmtInt(T.protocol.No.n)}) needed a repeat ${T.protocol.No.repeat_pct}% of the time, against ${T.protocol.Yes.repeat_pct}% for the rest: no real difference.`);
    chk.append(ul); top.append(chk);

    // From the team's data-quality review (docs/data-quality.md), counted program-wide in metrics.js
    const dqCard = card("Records we count with care");
    const dqList = el("ul", { class: "checks", style: "margin-top:8px" });
    const ditem = t => { const li = el("li"); const ic = el("span", { class: "ic" }, "!"); ic.style.color = "#b26a00"; li.append(ic, el("span", {}, t)); dqList.append(li); return li; };
    const A = stats(byId.ALL, MONTHS.map((_, i) => i)), late = A.pos_poct - sum(byId.ALL, "pos_poct_same_day", MONTHS.map((_, i) => i)), before = sum(byId.ALL, "pos_lab_before_result", MONTHS.map((_, i) => i));
    if (M.excluded_duplicate_visits) ditem(`${M.excluded_duplicate_visits} people have a second visit recorded on the same day. We keep the first and leave the later one out of every count.`);
    ditem(`A fast result is not always fast treatment. The analyser result takes about ${Math.round(A.tatPoctMin)} minutes, yet ${fmtInt(late)} of ${fmtInt(A.pos_poct)} analyser positives (${Math.round(100 * late / A.pos_poct)}%) were treated a day or more later. So we show time to result and time to treatment as two separate measures.`);
    ditem(`${fmtInt(before)} of ${fmtInt(A.pos_lab)} lab positives that were treated (${Math.round(100 * before / A.pos_lab)}%) got treatment on symptoms before the culture result could have been back. The lab's time to treatment is not simply a wait for the result.`);
    if (A.fuContra) ditem(`Follow-up is marked done for ${fmtInt(A.fuDone)} tests, but ${A.fuContra} of these have a comment saying the person moved or could not be found. We report both: ${fmtInt(A.fuDone)} as recorded, ${fmtInt(A.fuDone - A.fuContra)} counting only clear records.`);
    const dq = el("li"); const dqi = el("span", { class: "ic" }, "✓"); dqi.style.color = "var(--good-text)";
    const dqt = el("span", {}, "Every table was checked for 17 known traps. What we found and decided: ");
    dqt.append(el("a", { href: "https://github.com/Grace-techdev/palm-tree-hack-hearts/blob/main/docs/data-quality.md", target: "_blank", rel: "noopener" }, "docs/data-quality.md"), document.createTextNode("."));
    dq.append(dqi, dqt); dqList.append(dq);
    dqCard.append(dqList);

    const reg = card("Register changes that are not changes in disease");
    const rl = el("ul", { class: "checks", style: "margin-top:8px" });
    const ritem = t => { const li = el("li"); const ic = el("span", { class: "ic" }, "!"); ic.style.color = "#b26a00"; li.append(ic, el("span", {}, t)); rl.append(li); };
    ritem(`${T.reporting.region}: ARF jumps from about ${Math.round(T.reporting.before_2015_avg)} to ${Math.round(T.reporting.from_2015_avg)} episodes a year in 2015. That is when notification started across five WA regions, not an outbreak.`);
    ritem(`These registers start late, so earlier years show zero because there was no register, not because there was no ARF: ${T.register_start.map(r => `${r.region} (${r.first_year})`).join(", ")}.`);
    ritem(`December 2025 is a part month (data to ${longDate(SV.data_through)}). We never compare it with full months.`);
    reg.append(rl);
    const right = el("div", { style: "display:grid;gap:12px;align-content:start" }); right.append(reg, dqCard); top.append(right);
    root.append(top);

    // communities going quiet
    const q = card("Communities going quiet", "Clinic visits compared with the same months in the other years, so the usual seasonal dips are not flagged. This shows where to ask what happened. It does not rank communities.");
    const now = T.quiet.filter(x => x.flag === "check" || x.flag === "watch");
    const qm = T.quiet_months;
    q.append(el("p", { style: "margin:8px 0 4px;font-weight:600" }, `Now (${range(qm[0], qm[2])})`));
    if (now.length) {
      const nl = el("ul", { class: "checks" });
      now.sort((a, b) => a.name.localeCompare(b.name)).forEach(x => { const li = el("li"); const ic = el("span", { class: "ic" }, "!"); ic.style.color = "#b26a00"; const sp = el("span", {}, `${x.name}: ${x.obs} visits, against about ${Math.round(x.expected)} in the same months of other years. `); const bt = el("button", { class: "link" }, "Show"); bt.onclick = () => { pick = x.id; drawQuiet(); }; sp.append(bt); li.append(ic, sp); nl.append(li); });
      q.append(nl);
    } else q.append(el("p", {}, "No community is clearly quieter than usual right now."));
    q.append(el("p", { style: "margin:12px 0 4px;font-weight:600" }, "Quiet spells since 2023 (visits less than half the usual)"));
    const qt = el("table", { class: "rows" }); const qh = el("tr"); ["Community", "When", "Visits", "Usual", ""].forEach((x, i) => qh.append(el("th", { class: i === 2 || i === 3 ? "num" : "" }, x))); qt.append(qh);
    const spells = T.quiet.flatMap(x => x.episodes.map(e => ({ ...e, id: x.id, name: x.name }))).sort((a, b) => a.from.localeCompare(b.from));
    spells.forEach(s => { const r = el("tr"); if (area.id === s.id) r.className = "sel"; [s.name, range(s.from, s.to), s.visits, Math.round(s.usual)].forEach((x, i) => r.append(el("td", { class: i >= 2 ? "num" : "" }, String(x)))); const td = el("td"); const bt = el("button", { class: "link" }, "Show"); bt.onclick = () => { pick = s.id; drawQuiet(); }; td.append(bt); r.append(td); qt.append(r); });
    const qgrid = el("div", { class: "grid2" });
    const qleft = el("div", { class: "scroll", style: "max-height:330px" }); qleft.append(qt);
    const qright = el("div"); const qtitle = el("h2", { style: "font-size:14px" }); const qbox = el("div");
    qright.append(qtitle, legend([["var(--series-1)", "Visits that month"], ["var(--text-secondary)", "Usual for that month (other years)", true]]), qbox);
    const qbtn = el("button", { class: "secondary", style: "margin-top:6px" }, "Open this community in the overview"); qright.append(qbtn);
    qgrid.append(qleft, qright); q.append(qgrid);
    root.append(el("div", { style: "margin-top:12px" })); root.lastChild.append(q);
    let pick = area.kind === "community" && T.quiet.some(x => x.id === area.id) ? area.id : (spells.find(s => s.name === "Billabong Point") || spells[0]).id;
    function drawQuiet() {
      const x = T.quiet.find(z => z.id === pick); qtitle.textContent = `${x.name}: clinic visits each month`;
      qbtn.onclick = () => openCommunity(x.id);
      const s = x.series, idx = s.map(z => MONTHS.indexOf(z.m));
      const peak = Math.max(1, ...s.map(z => Math.max(z.obs, z.usual || 0)));
      const yMax = Math.ceil(peak / 4) * 4;
      const fr = frame(qbox, idx, yMax, v => String(Math.round(v)), [], 4);
      const pts = (key) => s.map((z, j) => [fr.x(j), z[key] == null ? null : fr.y(z[key])]);
      const toD = P => { let d = "", on = false; P.forEach(([X, Y]) => { if (Y == null) { on = false; return; } d += (on ? "L" : "M") + X + "," + Y; on = true; }); return d; };
      x.episodes.forEach(e => { const j0 = s.findIndex(z => z.m === e.from), j1 = s.findIndex(z => z.m === e.to); fr.svg.append(S("rect", { x: fr.x(j0) - fr.band / 2, width: fr.x(j1) - fr.x(j0) + fr.band, y: fr.T, height: fr.ph, fill: "rgba(251,179,21,0.18)" })); });
      fr.svg.append(S("path", { d: toD(pts("usual")), fill: "none", stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
      fr.svg.append(S("path", { d: toD(pts("obs")), fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-linejoin": "round" }));
      const hit = S("rect", { x: fr.L, y: fr.T, width: fr.W - fr.L - fr.R, height: fr.ph, fill: "transparent" }); fr.svg.append(hit);
      hit.addEventListener("pointermove", e => { const r = fr.svg.getBoundingClientRect(); const j = Math.max(0, Math.min(s.length - 1, Math.floor(((e.clientX - r.left) * (fr.W / r.width) - fr.L) / fr.band))); showTip(e, monthName(s[j].m), [["var(--series-1)", "visits", String(s[j].obs)], ["var(--text-secondary)", "usual", s[j].usual == null ? "–" : f1(s[j].usual)]]); });
      hit.addEventListener("pointerleave", hideTip);
    }

    // analyser gaps
    const gp = card("Analysers that went silent", "Gaps with no results that are very unlikely to be chance, given how busy that analyser usually is.");
    const kinds = { analyser_not_used: ["bad", "Clinic kept swabbing but sent swabs to the lab: the analyser was probably out of service"], no_visits: ["warn", "No clinic visits recorded at all: check that the clinic's data is still arriving"], few_visits: ["none", "Very few visits: probably a quiet period, not a fault"] };
    const gt = el("table", { class: "rows" }); const gh = el("tr"); ["Clinic", "Silent from", "To", "Days", "Usually", "Visits in gap", "What it probably means"].forEach((x, i) => gh.append(el("th", { class: i >= 3 && i <= 5 ? "num" : "" }, x))); gt.append(gh);
    T.silent.slice().sort((a, b) => a.from.localeCompare(b.from)).forEach(s => { const r = el("tr"); if (area.id === s.community_id) r.className = "sel"; [s.clinic, longDate(s.from), s.ongoing ? "still silent" : longDate(s.to), s.days, `${Math.round(s.expected_runs)} results`, `${s.visits_in_gap}${s.eligible_visits_in_gap ? ` (${s.eligible_visits_in_gap} swabbed)` : ""}`].forEach((x, i) => r.append(el("td", { class: i >= 3 ? "num" : "" }, String(x)))); const td = el("td"); const [k, txt] = kinds[s.kind]; td.append(verdict(k, txt)); r.append(td); gt.append(r); });
    gp.append(gt);
    root.append(el("div", { style: "margin-top:12px" })); root.lastChild.append(gp);

    // funnel plot
    const fu = card("Analyser failure rates, allowing for chance", `Share of first runs that were invalid, indeterminate or aborted, for each clinic's analyser (overall ${f1(T.fail_overall_pct)}%). Clinics with few runs swing more by chance, so the limits widen on the left. A dot above the outer line would need checking.`);
    fu.append(legend([["var(--series-1)", "A clinic's analyser"], ["var(--text-secondary)", "Limits: 95% (inner) and 99.8% (outer)", true]]));
    const fbox = el("div"); fu.append(fbox);
    const flagged = T.funnel.filter(x => x.flag !== "ok");
    const lots = T.lot_rates.filter(x => x.p_high < 0.025);
    fu.append(el("p", { class: "note" }, (flagged.length ? `Above the limits: ${flagged.map(x => x.name).join(", ")}. ` : "No analyser is above its limits: the differences between clinics are within what chance would give. ") +
      (lots.length ? `Tube lot ${lots.map(x => `${x.key} (${x.pct}%)`).join(", ")} is slightly high, but with ${T.lot_rates.length} lots compared, one this high is expected by chance. ` : "") + `No software version stands out.`));
    root.append(el("div", { style: "margin-top:12px" })); root.lastChild.append(fu);

    requestAnimationFrame(() => { drawQuiet(); drawFunnel(fbox, T, area); });
  }

  function drawFunnel(box, T, area) {
    const p = T.fail_overall_pct / 100, maxN = Math.max(...T.funnel.map(x => x.n)) * 1.05;
    const yMax = 20;
    const f = xyFrame(box, { xMin: 0, xMax: maxN, yMax, yFmt: v => v + "%", nTicks: 4, H: 240, xTitle: "First runs on the analyser",
      xTicks: [0, 100, 200, 300, 400, 500, 600].filter(v => v <= maxN).map(v => ({ v, label: String(v) })), label: "Funnel plot of analyser failure rates" });
    const lim = z => { const pts = []; for (let n = 8; n <= maxN; n += 4) pts.push([n, Math.min(yMax, 100 * (p + z * Math.sqrt(p * (1 - p) / n)))]); return pts; };
    [1.96, 3.09].forEach(z => f.svg.append(S("path", { d: pathFor(f, lim(z)), fill: "none", stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 4" })));
    f.svg.append(S("line", { x1: f.x(0), x2: f.x(maxN), y1: f.y(100 * p), y2: f.y(100 * p), stroke: "var(--axis)", "stroke-width": 1 }));
    const ot = S("text", { x: f.x(maxN * 0.7), y: f.y(100 * p) + 14, "text-anchor": "middle", fill: "var(--text-secondary)", "font-size": 11 }); ot.textContent = `overall ${(100 * p).toFixed(1)}%`; f.svg.append(ot);
    T.funnel.forEach(x => {
      const sel = area.id === x.community_id, g = S("g", { tabindex: 0 });
      const cx = f.x(x.n), cy = f.y(Math.min(yMax, x.pct));
      g.append(S("circle", { cx, cy, r: sel ? 6 : 4.5, fill: "var(--series-1)", stroke: sel ? "var(--text-primary)" : "var(--surface-1)", "stroke-width": 2 }));
      if (sel) { const t = S("text", { x: cx + 9, y: cy + 4, fill: "var(--text-primary)", "font-size": 11 }); t.textContent = x.name; g.append(t); }
      g.append(S("circle", { cx, cy, r: 12, fill: "transparent" }));
      const rows = [[null, "failed first runs", `${x.fails} of ${x.n} (${x.pct}%)`], [null, "chance of this many or more", x.p_high < 0.001 ? "under 0.1%" : `${(100 * x.p_high).toFixed(1)}%`]];
      g.addEventListener("pointermove", e => showTip(e, x.clinic, rows)); g.addEventListener("pointerleave", hideTip);
      g.addEventListener("focus", () => { const bb = g.getBoundingClientRect(); showTip({ clientX: bb.right, clientY: bb.top }, x.clinic, rows); }); g.addEventListener("blur", hideTip);
      f.svg.append(g);
    });
  }

  setTab(window.TAB);
})();
