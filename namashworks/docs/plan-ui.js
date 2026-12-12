// "Plan ahead": service-level forecasts and the policy suggestions they trigger.
// "How it fits": the system design (HLD): where identity lives and what crosses each boundary.
// Uses helpers from index.html (el, S, $, showTip, hideTip, fmtInt, monthName, byId, M).
"use strict";
(function () {
  const FC = window.FORECAST, SV = window.SILVER;
  document.head.append(el("style", {}, `
    .sugg { border: 1px solid var(--border); border-radius: 10px; padding: 12px; background: var(--surface-1); display: grid; gap: 6px; }
    .sugg h3 { font-size: 14px; margin: 0; }
    .sugg .why { font-size: 13px; }
    .sugg .meta { display: flex; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-secondary); align-items: center; }
    .sugg .act { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .sugg input { font: inherit; font-size: 13px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-1); color: var(--text-primary); width: 150px; }
    .suggs { display: grid; gap: 10px; }
    .hld svg { width: 100%; height: auto; display: block; }
    .hld text { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    .flows td, .flows th { text-align: left; vertical-align: top; font-size: 13px; padding: 6px; }
  `));

  // ---------------------------------------------------------------- PLAN AHEAD
  function areaForForecast(area) {
    if (area.kind === "all") return FC.areas.find(a => a.id === "ALL");
    if (area.kind === "region") return FC.areas.find(a => a.id === area.id);
    return FC.areas.find(a => a.id === area.region_id);
  }
  const sum = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
  const mLabel = m => monthName(m);

  function forecastChart(box, f, label) {
    const hist = f.history, fc = f.forecast, all = [...hist.map(h => ({ m: h.m, v: h.v })), ...fc.map(x => ({ m: x.m, mid: x.mid, lo: x.lo, hi: x.hi }))];
    const W = Math.max(320, box.clientWidth || 600), H = 200, L = 40, R = 14, T = 12, B = 26, pw = W - L - R, ph = H - T - B;
    const peak = Math.max(...hist.map(h => h.v), ...fc.map(x => x.hi));
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find(s => s * 4 >= peak) || 1000, yMax = step * 4;
    const x = j => L + pw * (j + 0.5) / all.length, y = v => T + ph - v / yMax * ph;
    const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": label });
    const g = S("g", { class: "axis" });
    for (let k = 0; k <= 4; k++) { const yy = y(step * k); g.append(S("line", { x1: L, x2: W - R, y1: yy, y2: yy, stroke: k ? "var(--grid)" : "var(--axis)" })); const t = S("text", { x: L - 6, y: yy + 4, "text-anchor": "end" }); t.textContent = fmtInt(step * k); g.append(t); }
    all.forEach((p, j) => { if (p.m.endsWith("-01") || j === all.length - 1) { const t = S("text", { x: x(j), y: H - 8, "text-anchor": "middle" }); t.textContent = p.m.endsWith("-01") ? p.m.slice(0, 4) : ""; g.append(t); } });
    svg.append(g);
    const j0 = hist.length;
    // forecast band (80% range) and dashed forecast line
    let band = `M${x(j0 - 1)},${y(hist.at(-1).v)}`; fc.forEach((p, k) => band += `L${x(j0 + k)},${y(p.hi)}`);
    for (let k = fc.length - 1; k >= 0; k--) band += `L${x(j0 + k)},${y(fc[k].lo)}`; band += "Z";
    svg.append(S("path", { d: band, fill: "var(--series-1-wash)" }));
    const X0 = x(j0) - pw / all.length / 2;
    svg.append(S("line", { x1: X0, x2: X0, y1: T, y2: T + ph, stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }));
    const tl = S("text", { x: X0 - 4, y: T + 10, "text-anchor": "end", fill: "var(--text-secondary)", "font-size": 11 }); tl.textContent = "Forecast →"; svg.append(tl);
    svg.append(S("path", { d: hist.map((h, j) => (j ? "L" : "M") + x(j) + "," + y(h.v)).join(""), fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-linejoin": "round" }));
    svg.append(S("path", { d: `M${x(j0 - 1)},${y(hist.at(-1).v)}` + fc.map((p, k) => `L${x(j0 + k)},${y(p.mid)}`).join(""), fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-dasharray": "4 3" }));
    fc.forEach((p, k) => svg.append(S("circle", { cx: x(j0 + k), cy: y(p.mid), r: 4, fill: "var(--surface-1)", stroke: "var(--series-1)", "stroke-width": 2 })));
    const hit = S("rect", { x: L, y: T, width: pw, height: ph, fill: "transparent" }); svg.append(hit);
    hit.addEventListener("pointermove", e => { const r = svg.getBoundingClientRect(); const j = Math.max(0, Math.min(all.length - 1, Math.floor(((e.clientX - r.left) * W / r.width - L) / (pw / all.length)))); const p = all[j];
      showTip(e, mLabel(p.m), p.v != null ? [["var(--series-1)", "actual", fmtInt(p.v)]] : [["var(--series-1)", "forecast", fmtInt(Math.round(p.mid))], [null, "80% range", `${fmtInt(Math.round(p.lo))} to ${fmtInt(Math.round(p.hi))}`]]); });
    hit.addEventListener("pointerleave", hideTip);
    box.replaceChildren(svg);
  }

  function decisionKey(id) { return `strep-pulse-policy:${id}:${FC.last_full_month}`; }
  function suggestionCard({ id, title, why, owner, confidence, extra }) {
    const c = el("div", { class: "sugg" });
    c.append(el("h3", {}, title), el("div", { class: "why" }, why));
    const meta = el("div", { class: "meta" }); meta.append(el("span", {}, `Who decides: ${owner}`)); if (confidence) meta.append(el("span", { class: "verdict v-none" }, confidence)); c.append(meta);
    if (extra) c.append(extra);
    const act = el("div", { class: "act" }); c.append(act);
    const draw = () => {
      act.replaceChildren();
      const d = JSON.parse(localStorage.getItem(decisionKey(id)) || "null");
      if (d) { act.append(el("span", { class: "verdict " + (d.yes ? "v-good" : "v-none") }, `${d.yes ? "Approved" : "Declined"} by ${d.by}, ${new Date(d.at).toLocaleDateString("en-AU")}`)); const u = el("button", { class: "secondary" }, "Undo"); u.onclick = () => { localStorage.removeItem(decisionKey(id)); draw(); }; act.append(u); return; }
      const inp = el("input", { placeholder: "Your name or role", "aria-label": "Your name or role" });
      const yes = el("button", {}, "Approve"), no = el("button", { class: "secondary" }, "Decline");
      const save = ok => { if (!inp.value.trim()) { inp.focus(); return; } localStorage.setItem(decisionKey(id), JSON.stringify({ yes: ok, by: inp.value.trim(), at: Date.now() })); draw(); };
      yes.onclick = () => save(true); no.onclick = () => save(false);
      act.append(inp, yes, no, el("span", { class: "note" }, "Suggestion only: nothing happens until a person approves."));
    };
    draw();
    return c;
  }

  function renderPlan(area) {
    const root = $("tab-plan"); root.replaceChildren();
    const fa = areaForForecast(area), allA = FC.areas.find(a => a.id === "ALL");
    const hz = `${mLabel(FC.horizon[0])} to ${mLabel(FC.horizon.at(-1))}`;
    const head = el("section", { class: "card" });
    head.append(el("h2", {}, "Plan ahead: forecasts for services, not people"),
      el("p", { class: "sub" }, `Forecasts for ${hz}, for regions and clinics only. No person is scored or predicted, and no Medicare or other personal identifier is used. Each forecast can trigger a suggestion, which a named person approves or declines.`));
    root.append(head);

    const tf = fa.tests, pf = fa.pos;
    const tiles = el("section", { class: "tiles", style: "margin-top:12px" });
    const t = (label, val, note) => { const d = el("div", { class: "card tile" }); d.append(el("div", { class: "label" }, label), el("div", { class: "value" }, val), el("div", { class: "delta" }, note)); return d; };
    tiles.append(
      t(`Expected Strep A tests, ${hz}`, fmtInt(Math.round(sum(tf.forecast, "mid"))), `80% range ${fmtInt(Math.round(sum(tf.forecast, "lo")))} to ${fmtInt(Math.round(sum(tf.forecast, "hi")))}. Same months last year: ${fmtInt(tf.same3_last_year)}`),
      t("Expected positives", fmtInt(Math.round(sum(pf.forecast, "mid"))), `Against ${fmtInt(pf.last3_actual)} in the last 3 full months`),
      t("How accurate was this last year?", `±${Math.round(tf.mape_pct)}%`, "Average miss on monthly tests when we ran the same method on 2025"),
      t("Analyser tubes to order (all clinics)", fmtInt(FC.tube_orders.reduce((s, o) => s + o.suggested_tubes, 0)), `Includes ${FC.repeat_rate_pct}% repeats and a buffer, because running out costs more than spare tubes`));
    root.append(tiles);

    const g = el("div", { class: "grid2" });
    const c1 = el("section", { class: "card" }); c1.append(el("h2", {}, `Tests each month: ${fa.name}`), el("p", { class: "sub" }, area.kind === "community" ? `Shown for ${fa.name}, the region ${area.name} is in. A single clinic is too small to forecast reliably.` : "Solid line: what happened. Dashed line and shading: forecast with its 80% range, based on how far last year's forecasts missed."));
    const b1 = el("div"); c1.append(b1);
    const c2 = el("section", { class: "card" }); c2.append(el("h2", {}, `Positive tests each month: ${fa.name}`), el("p", { class: "sub" }, `Last year this method missed monthly positives by ${Math.round(pf.mape_pct)}% on average here.`));
    const b2 = el("div"); c2.append(b2);
    g.append(c1, c2); root.append(g);

    // ---- suggestions (policy rules) ----
    const sc = el("section", { class: "card", style: "margin-top:12px" });
    sc.append(el("h2", {}, "Suggested actions"), el("p", { class: "sub" }, "Each rule is written out, so anyone can see why a suggestion appeared. Suggestions are about services: stock, staffing, outreach, programs. Never about a person."));
    const list = el("div", { class: "suggs" }); sc.append(list);
    const conf = mape => `Last year's forecasts here missed by ±${Math.round(mape)}% on average`;

    // Rule 1: seasonal peak in positives
    FC.areas.filter(a => a.id !== "ALL").forEach(a => {
      const exp = sum(a.pos.forecast, "mid"), lo = sum(a.pos.forecast, "lo");
      if (exp >= 10 && lo > a.pos.last3_actual && a.pos.mape_pct <= 40) list.append(suggestionCard({ id: "peak-" + a.id,
        title: `Plan extra skin-sore and sore-throat outreach in ${a.name}, ${hz}`,
        why: `About ${Math.round(exp)} positive tests expected (80% range ${Math.round(lo)} to ${Math.round(sum(a.pos.forecast, "hi"))}), against ${a.pos.last3_actual} in the last 3 months. Even the low end of the range is above the recent level. Rule: suggest when the low end of the forecast is above the last 3 months, and last year's forecasts for this region were within ±40% on average.`,
        owner: "Regional manager, with community-controlled clinics", confidence: conf(a.pos.mape_pct) }));
    });
    // Rule 2: analyser tube orders
    const tbl = el("details"); tbl.append(el("summary", { class: "note" }, "Show the order for each clinic"));
    const tt = el("table", { class: "rows" }); const hr = el("tr"); ["Clinic", "Expected analyser tests", "Tubes", "Based on"].forEach((h, i) => hr.append(el("th", { class: i === 1 || i === 2 ? "num" : "" }, h))); tt.append(hr);
    FC.tube_orders.forEach(o => { const r = el("tr"); if (area.id === o.community_id) r.className = "sel"; [o.clinic, Math.round(o.expected_tests), o.suggested_tubes, o.basis].forEach((v, i) => r.append(el("td", { class: i === 1 || i === 2 ? "num" : "" }, String(v)))); tt.append(r); });
    tbl.append(tt);
    list.append(suggestionCard({ id: "tubes", title: `Order analyser test tubes for ${hz}: ${fmtInt(FC.tube_orders.reduce((s, o) => s + o.suggested_tubes, 0))} across ${FC.tube_orders.length} clinics`,
      why: `Each clinic's expected analyser tests, plus ${FC.repeat_rate_pct}% for repeats, plus a buffer for a busy season. Remote deliveries are slow, and a clinic without tubes falls back to the lab and 3-day waits.`,
      owner: "Program logistics officer", confidence: "Generous on purpose: running out costs more than spare tubes", extra: tbl }));
    // Rule 3: communities quiet now
    SV.trust.quiet.filter(q => q.flag === "watch" || q.flag === "check").forEach(q => list.append(suggestionCard({ id: "quiet-" + q.id,
      title: `Call the clinic at ${q.name} to ask how things are`,
      why: `${q.obs} clinic visits in the last 3 full months, against about ${Math.round(q.expected)} in the same months of other years. It could be staffing, a data link, people away, or truly fewer infections. Only the clinic knows.`,
      owner: "Regional manager", confidence: "Visits compared with the same months in other years" })));
    // Rule 4: programs with clear evidence
    SV.programs.filter(p => p.clear && p.aim === "adherence" && p.effect > 0).forEach(p => list.append(suggestionCard({ id: "prog-" + p.id,
      title: `Consider "${p.name}" for other remote regions`,
      why: `In ${p.region_names.join(", ")}, the share of scheduled injections given rose from ${p.program_before}% to ${p.program_after}%, while comparison regions barely moved (${p.others_before}% to ${p.others_after}%): about ${p.effect} points better (95% CI ${p.lo} to ${p.hi}). This is evidence it can work, not proof it will work elsewhere.`,
      owner: "Health service executive, with community boards", confidence: "Difference in differences, 3 years each side" })));
    root.append(sc);
    root.append(el("p", { class: "note" }, "Not done on purpose: no risk score for any person, no linking to Medicare or other identifiers, no ranking of communities. Those belong inside the clinic, under community governance, if anywhere. See \"How it fits\"."));
    requestAnimationFrame(() => { forecastChart(b1, tf, "Monthly tests with forecast"); forecastChart(b2, pf, "Monthly positives with forecast"); });
  }

  // ---------------------------------------------------------------- HOW IT FITS (HLD)
  function renderDesign() {
    const root = $("tab-design"); if (root.firstChild) return;
    const head = el("section", { class: "card" });
    head.append(el("h2", {}, "How it fits: system design"),
      el("p", { class: "sub" }, "Where identity lives, what crosses each boundary, and where a person says yes. Identity stays where care happens. Only counts leave the clinic, and only if the community says so."));
    const box = el("div", { class: "hld" }); head.append(box);
    root.append(head);

    const svg = S("svg", { viewBox: "0 0 1120 640", role: "img", "aria-label": "System design: clinic, community governance, Strep A Pulse analytics, and decision makers" });
    const defs = S("defs"); const mk = S("marker", { id: "arr", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }); mk.append(S("path", { d: "M0,0 L10,5 L0,10 z", fill: "var(--text-secondary)" })); defs.append(mk); svg.append(defs);
    const zone = (x, w, title, sub, fill) => { svg.append(S("rect", { x, y: 10, width: w, height: 620, rx: 14, fill, stroke: "var(--border)" })); const t = S("text", { x: x + 14, y: 36, "font-size": 15, "font-weight": 700, fill: "var(--text-primary)" }); t.textContent = title; svg.append(t); const s = S("text", { x: x + 14, y: 54, "font-size": 11.5, fill: "var(--text-secondary)" }); s.textContent = sub; svg.append(s); };
    const node = (x, y, w, h, title, lines, strong) => {
      svg.append(S("rect", { x, y, width: w, height: h, rx: 10, fill: "var(--surface-1)", stroke: strong ? "var(--series-1)" : "var(--axis)", "stroke-width": strong ? 2 : 1 }));
      const t = S("text", { x: x + 10, y: y + 20, "font-size": 13, "font-weight": 600, fill: "var(--text-primary)" }); t.textContent = title; svg.append(t);
      lines.forEach((l, i) => { const s = S("text", { x: x + 10, y: y + 38 + i * 15, "font-size": 11.5, fill: "var(--text-secondary)" }); s.textContent = l; svg.append(s); });
    };
    const arrow = (x1, y1, x2, y2, label, ly) => { svg.append(S("path", { d: `M${x1},${y1} L${x2},${y2}`, stroke: "var(--text-secondary)", "stroke-width": 1.5, fill: "none", "marker-end": "url(#arr)" })); if (label) { const t = S("text", { x: (x1 + x2) / 2, y: ly ?? (y1 + y2) / 2 - 6, "text-anchor": "middle", "font-size": 11, fill: "var(--text-primary)" }); t.textContent = label; svg.append(t); } };

    zone(10, 300, "1. Inside the clinic", "Identified data. Care for the person in front of you.", "rgba(244,114,48,0.07)");
    zone(330, 220, "2. Community governance", "Decides what leaves the clinic.", "rgba(0,184,148,0.08)");
    zone(570, 300, "3. Strep A Pulse", "Aggregates only. No identities.", "rgba(37,125,224,0.07)");
    zone(890, 220, "4. People who decide", "Nothing acts on its own.", "rgba(106,76,226,0.07)");

    node(26, 72, 268, 74, "Point-of-care analyser", ["Strep A result in about 40 minutes", "Sends HL7: sample ID only, no name"]);
    node(26, 186, 268, 118, "Clinic patient record system", ["Identity, Medicare number and IHI", "Visits, tests, treatment, recalls", "Medicare and IHI used here only:", "billing, My Health Record, care"], true);
    node(26, 344, 200, 60, "Pathology lab", ["Culture results in 2 to 5 days"]);
    node(26, 446, 268, 74, "Clinic staff", ["Treat, follow up, give injections", "Use identified data for care only"]);
    node(346, 150, 188, 132, "Aggregation gateway", ["Reads visits, tests, treatment", "Counts per community per month", "Small numbers suppressed", "Identifiers, sample IDs stripped"], true);
    node(346, 344, 188, 104, "Community data board", ["Sets the sharing rules", "Can switch any feed off", "CARE principles,", "Maiam nayri Wingara"]);
    node(586, 72, 268, 74, "Device monitor (Live feed)", ["Per analyser: results, failures,", "silences. Sample IDs dropped."]);
    node(586, 170, 268, 74, "Trust checks", ["Reconcile feed and records, time zones,", "quiet clinics, failure funnel"]);
    node(586, 268, 268, 74, "Dashboards and forecasts", ["Overview, Did it help?, Plan ahead", "Compares each place with its own past"]);
    node(586, 366, 268, 90, "Write-up and number checker", ["AI (Claude) sees the facts list only", "Every number checked against data", "Red numbers block approval"]);
    node(586, 480, 268, 74, "Audit log", ["Who approved what, and when", "Approval tied to the data extract"]);
    node(906, 120, 188, 90, "Clinic manager", ["Approves read-outs", "and write-ups", "Acts on alerts"]);
    node(906, 250, 188, 90, "Regional manager", ["Approves stock, outreach,", "calls to quiet clinics"]);
    node(906, 380, 188, 90, "Community meeting", ["Gets the printed update", "Owns its own story"]);

    arrow(160, 146, 160, 184, "results (HL7)", 168);
    arrow(100, 344, 100, 306, "culture results", 330);
    arrow(262, 446, 262, 306, "care", 430);
    arrow(294, 228, 344, 216);
    arrow(440, 344, 440, 284, "rules", 318);
    arrow(534, 216, 584, 296, "counts", 250);
    arrow(294, 100, 584, 100, "device events only, via the gateway (no sample IDs)", 92);
    arrow(854, 300, 904, 290); arrow(854, 400, 904, 170); arrow(854, 110, 904, 150);
    arrow(1000, 340, 1000, 378, "approved update", 362);
    arrow(854, 516, 1000, 472);
    const stop = S("text", { x: 160, y: 590, "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "#8a1c1c" }); stop.textContent = "Medicare and IHI never cross this line →"; svg.append(stop);
    svg.append(S("line", { x1: 320, x2: 320, y1: 70, y2: 610, stroke: "#dc3c3d", "stroke-width": 2, "stroke-dasharray": "6 4" }));
    box.append(svg);

    const fl = el("section", { class: "card", style: "margin-top:12px" });
    fl.append(el("h2", {}, "What crosses each boundary"));
    const t = el("table", { class: "rows flows" }); const hr = el("tr"); ["From → to", "What is sent", "What is never sent", "Control"].forEach(h => hr.append(el("th", {}, h))); t.append(hr);
    [["Analyser → clinic record system", "HL7 result with a sample ID", "Name, Medicare, IHI (the analyser never knows the person)", "Clinic links the sample to the visit"],
      ["Clinic → aggregation gateway", "Visits, tests, results, treatment dates", "Leaves the clinic only after aggregation", "Runs inside the clinic or its ACCHO"],
      ["Gateway → Strep A Pulse", "Counts per community per month; small numbers suppressed", "Any identifier, any single person's record", "Community data board's rules; can be switched off"],
      ["Analyser → device monitor", "Device ID, time, result type, failures", "Sample IDs (dropped at the gateway)", "Device health only"],
      ["Strep A Pulse → AI (Claude)", "The facts list for one area and period", "Anything person-level", "Prompt shown in full; output number-checked"],
      ["Strep A Pulse → people", "Dashboards, alerts, suggestions, drafts", "Rankings of communities, scores for people", "Named approval; audit log"]]
      .forEach(r => { const tr = el("tr"); r.forEach(c => tr.append(el("td", {}, c))); t.append(tr); });
    fl.append(t);
    fl.append(el("p", { class: "note" }, "Why no Medicare linkage in the analytics: a Medicare number is a government identifier, and the Privacy Act limits using it beyond its permitted purposes. Healthcare identifiers (IHI) have their own Act with strict uses. And scoring identifiable Aboriginal and Torres Strait Islander people centrally runs against Indigenous Data Sovereignty. Identified recall lists (for example, for injections) belong in the clinic system, run by the clinic."));
    fl.append(el("p", { class: "note" }, "In this hackathon build, the gateway is played by our pipeline scripts reading the synthetic CSVs, and the Live feed replays the synthetic HL7 file."));
    root.append(fl);
  }

  window.renderPlan = function (area) {
    if (window.TAB === "plan") renderPlan(area);
    if (window.TAB === "design") renderDesign();
  };
})();
