// Gold views:
//  "Write-up": AI drafts the words, the page checks every number against the data,
//              a person approves, then a one-page update prints for the community.
//  "Live feed": replays the raw analyser (HL7) feed as if live, parsing each message
//               in the browser, catching resent duplicates and silent analysers.
// Uses helpers from index.html (el, $, stats, periodIdx, priorIdx, MONTHS, M, byId, showTip, hideTip).
"use strict";
(function () {
  const css = `
  .steps { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .step h2 .n { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--series-1); color: #fff; font-size: 12px; margin-right: 6px; }
  .facts { width: 100%; font-size: 13px; }
  .facts td { padding: 3px 4px; border-bottom: 1px solid var(--grid); }
  .facts td.num { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  textarea.draft { width: 100%; min-height: 190px; font: inherit; font-size: 14px; padding: 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-1); color: var(--text-primary); resize: vertical; }
  .btnrow { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; align-items: center; }
  .checked { font-size: 14px; line-height: 1.7; white-space: pre-wrap; border: 1px solid var(--grid); border-radius: 8px; padding: 10px; background: var(--page); min-height: 80px; }
  mark.ok { background: #d9f2dd; color: #0b4d15; border-radius: 3px; padding: 0 2px; }
  mark.bad { background: #fbd5d5; color: #7a1010; border-radius: 3px; padding: 0 2px; outline: 1px solid #dc3c3d; }
  mark.date { background: none; color: inherit; }
  mark.lang { background: #ffefc2; color: #5c3d00; border-radius: 3px; padding: 0 2px; }
  .summary-line { font-size: 13px; margin: 8px 0; display: flex; gap: 8px; flex-wrap: wrap; }
  details.prompt summary { cursor: pointer; font-size: 12px; color: var(--text-secondary); }
  details.prompt pre { white-space: pre-wrap; font-size: 12px; background: var(--page); padding: 8px; border-radius: 8px; max-height: 220px; overflow: auto; }
  .live-controls { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
  .clock { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .clinics { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 6px; }
  .clinic { border: 1px solid var(--border); border-radius: 8px; padding: 6px 8px; font-size: 12px; background: var(--surface-1); }
  .clinic b { display: block; font-size: 12px; }
  .clinic .st { display: flex; align-items: center; gap: 5px; color: var(--text-secondary); }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
  .clinic.alert { border-color: #dc3c3d; box-shadow: inset 3px 0 0 #dc3c3d; }
  .log { font-size: 12px; font-variant-numeric: tabular-nums; max-height: 420px; overflow: auto; margin: 0; padding: 0; list-style: none; }
  .log li { padding: 3px 0; border-bottom: 1px solid var(--grid); display: grid; grid-template-columns: 118px 1fr; gap: 8px; }
  .log li .t { color: var(--text-secondary); }
  .log li.warn { background: #fff7e0; } .log li.bad { background: #fdecec; } .log li.good { background: #ecf8ee; }
  #print-area { display: none; }
  @media print {
    body * { visibility: hidden; }
    #print-area, #print-area * { visibility: visible; }
    #print-area { display: block; position: absolute; left: 0; top: 0; width: 100%; padding: 24px; font: 14px/1.6 system-ui, sans-serif; color: #000; }
    #print-area h1 { font-size: 22px; margin: 0 0 4px; }
    #print-area .meta { color: #444; font-size: 12px; }
    #print-area .figs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }
    #print-area .figs div { border: 1px solid #999; border-radius: 8px; padding: 8px; }
    #print-area .figs b { display: block; font-size: 20px; }
  }
  @media (max-width: 860px) { .steps { grid-template-columns: 1fr; } }`;
  document.head.append(el("style", {}, css));

  const SV = window.SILVER, FEED = window.FEED;
  const r1 = x => Math.round(x * 10) / 10;

  // =====================================================================
  // WRITE-UP: facts -> AI prompt -> draft -> number check -> approve -> print
  // =====================================================================
  function periodText(p, idx) {
    if (p === "all") return `${monthName(MONTHS[idx[0]])} to ${monthName(MONTHS[idx.at(-1)])}`;
    if (p === "last12") return `the 12 months to ${monthName(MONTHS[idx.at(-1)])}`;
    return p;
  }
  function factsFor(area, p) {
    const idx = periodIdx(p), pi = priorIdx(idx), cur = stats(area, idx), prev = pi ? stats(area, pi) : null;
    const F = [];
    const add = (label, value, kind, decimals = 0) => { if (value != null && isFinite(value)) F.push({ label, value, kind, decimals }); };
    add("Strep A tests", cur.tests, "count");
    add("Share of tests run on the point-of-care analyser (%)", cur.poctShare, "pct");
    add("Tests sent to the lab", cur.lab, "count");
    add("Positive tests", cur.pos, "count");
    add("Share of tests positive (%)", cur.posRate, "pct");
    add("Positive tests with treatment recorded", cur.treated, "count");
    add("Average days from positive test to treatment", cur.avgDays, "days", 1);
    add("Positives treated the same day (%)", cur.sameRate, "pct");
    add("Positive tests with no treatment recorded", cur.untreated, "count");
    add("Clinic visits", cur.visits, "count");
    if (cur.pos_poct >= MIN_N) add("Average days to treatment when the analyser found the positive", cur.days_poct / cur.pos_poct, "days", 1);
    if (cur.pos_lab >= MIN_N) add("Average days to treatment when the swab went to the lab", cur.days_lab / cur.pos_lab, "days", 1);
    // time to result is a separate step from time to treatment
    add("Average minutes from swab to analyser result", cur.tatPoctMin, "count");
    add("Average days from swab to lab culture result", cur.tatLabDays, "days", 1);
    add("Analyser positives treated a day or more after the test (%)", cur.poctLatePct, "pct");
    add("Lab positives treated on symptoms before the culture result could have been back (%)", cur.labBeforePct, "pct");
    if (cur.fuContra) {
      add("Tests with follow-up recorded as done", cur.fuDone, "count");
      add("Of those, comment says the person moved or could not be found", cur.fuContra, "count");
      add("Tests followed up, counting only clear records", cur.fuDone - cur.fuContra, "count");
    }
    if (prev) {
      add("Strep A tests in the same months a year earlier", prev.tests, "count");
      if (prev.tests) add("Change in tests on a year earlier (%)", Math.abs(100 * (cur.tests - prev.tests) / prev.tests), "pct");
      add("Average days to treatment a year earlier", prev.avgDays, "days", 1);
      add("Same-day treatment a year earlier (%)", prev.sameRate, "pct");
      if (prev.sameRate != null && cur.sameRate != null) add("Change in same-day treatment (percentage points)", Math.abs(Math.round(cur.sameRate) - Math.round(prev.sameRate)), "pts");
      if (prev.avgDays != null && cur.avgDays != null) add("Change in average days to treatment", Math.abs(+cur.avgDays.toFixed(1) - +prev.avgDays.toFixed(1)), "days", 1);
    }
    add("Months covered", idx.length, "count");
    const thin = idx.filter(i => area.m.tests[i] < MIN_N).length;
    if (thin) { add("Months with too few tests to show a rate", thin, "count"); add("Fewest tests needed to show a rate", MIN_N, "count"); }
    if (area.kind !== "community") add("Communities included", area.n_communities, "count");
    // Small cells: for a single community, people counts of 1 to 4 are not listed or shared.
    if (area.kind === "community") {
      const people = /tests|visits|positive|follow|comment/i;
      for (let k = F.length - 1; k >= 0; k--) { const f = F[k]; if (f.kind === "count" && people.test(f.label) && !/months|minutes|fewest/i.test(f.label) && f.value > 0 && f.value < MIN_N) F.splice(k, 1); }
      if (!F.some(f => f.label.startsWith("Fewest"))) add("Smallest count shown for a single community", MIN_N, "count");
    }
    const pc = SV.impact.per_community.find(x => x.id === area.id);
    if (pc && pc.before.treated >= MIN_N && pc.after.treated >= MIN_N) {
      add("Average days to treatment before the analyser arrived (whole program)", pc.before.avg_days, "days", 1);
      add("Average days to treatment after the analyser arrived (whole program)", pc.after.avg_days, "days", 1);
    }
    const ctx = [];
    if (area.kind === "community") ctx.push(area.poct_start ? `The point-of-care analyser started at this clinic on ${longDate(area.poct_start)}.` : "This community does not have the point-of-care analyser; all swabs go to the lab.");
    if (idx.includes(MONTHS.length - 1) && M.last_month_partial) ctx.push(`${monthName(MONTHS.at(-1))} is a part month (data to ${longDate(M.data_through)}).`);
    const q = SV.trust.quiet.find(x => x.id === area.id);
    if (q && (q.flag === "watch" || q.flag === "check")) ctx.push(`Clinic visits in the last three full months (${q.obs}) are lower than usual for those months (about ${Math.round(q.expected)}).`);
    return { F, ctx, idx, cur };
  }
  const fmtFact = f => f.kind === "pct" || f.kind === "pts" ? Math.round(f.value) + (f.kind === "pct" ? "%" : " points") : f.kind === "days" ? f.value.toFixed(1) : fmtInt(Math.round(f.value));

  function buildPrompt(area, p, facts) {
    return `You are helping the manager of a remote health clinic write a short update about Strep A testing for ${area.kind === "all" ? "all program communities" : area.name}, covering ${periodText(p, facts.idx)}. It will be read aloud at a community health meeting.

Rules:
- Use ONLY the facts below. Do not add, estimate or calculate any other numbers.
- Round as given. Percentages as whole numbers, days to one decimal place.
- Do not rank or compare communities with each other.
- Do not say the point-of-care analyser caused a change, and make no claims about rheumatic fever or heart disease.
- Nothing about individual people.
- Plain English for a general audience: short sentences, no jargon.
- Write three short paragraphs, then one line starting "Things to check:".

Facts:
${facts.F.map(f => `- ${f.label}: ${fmtFact(f)}`).join("\n")}
${facts.ctx.map(c => `- ${c}`).join("\n")}`;
  }

  // ---- the number checker ----
  const MONTH_RE = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
  const NUM_RE = new RegExp(`(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.(\\d+))?(\\s?%|\\s?per ?cent|\\s?percentage points?|\\s?points?)?`, "gi");
  const LANG = [
    { re: /\b(rank(?:s|ed|ing)?|best|worst|top|bottom|league|outperform\w*|underperform\w*|lagging|leading)\b/gi, why: "Ranking language: this tool does not rank or compare communities." },
    { re: /\b(caused?|causing|because of|due to|thanks to|as a result of|proves?|proved|resulted in|led to|leading to|reduced (?:rheumatic|ARF))\b/gi, why: "A claim about cause: the data show what changed, not why." },
    { re: /\b(rheumatic|ARF|RHD|heart disease)\b/gi, why: "Rheumatic fever or heart disease: we have no evidence of a change yet, so don't imply one." },
    { re: /\b([PGVST]\d{5,6})\b/g, why: "Looks like a person, visit or sample ID: never put these in a shared report." },
    { re: /\b(diagnos\w*|should (?:be )?(?:get|treated|given)|needs? antibiotics)\b/gi, why: "Clinical advice about people: this tool doesn't diagnose or triage." },
  ];
  function checkText(text, facts) {
    const items = [];
    let m; NUM_RE.lastIndex = 0;
    while ((m = NUM_RE.exec(text))) {
      const raw = m[0], whole = +m[1].replace(/,/g, ""), dec = m[2] || "", v = +(whole + (dec ? "." + dec : "")), d = dec.length;
      const unit = (m[3] || "").toLowerCase().trim();
      const before = text.slice(Math.max(0, m.index - 12), m.index), after = text.slice(m.index + raw.length, m.index + raw.length + 12);
      const isDate = new RegExp(`${MONTH_RE}\\.?\\s*$`, "i").test(before) || new RegExp(`^\\s*${MONTH_RE}\\b`, "i").test(after) || (d === 0 && !unit && whole >= 2010 && whole <= 2030);
      if (isDate) { items.push({ start: m.index, end: m.index + raw.length, cls: "date" }); continue; }
      const wantPct = unit.includes("%") || unit.includes("cent"), wantPts = unit.includes("point");
      const hit = facts.F.find(f => {
        if (wantPct && f.kind !== "pct") return false;
        if (wantPts && !(f.kind === "pts" || f.kind === "pct")) return false;
        const fv = +f.value.toFixed(d);
        return Math.abs(fv - v) < 1e-9;
      });
      items.push({ start: m.index, end: m.index + raw.length, cls: hit ? "ok" : "bad", why: hit ? `Matches: ${hit.label} (${fmtFact(hit)})` : "Not found in the data for this area and period" });
    }
    LANG.forEach(({ re, why }) => { re.lastIndex = 0; let x; while ((x = re.exec(text))) items.push({ start: x.index, end: x.index + x[0].length, cls: "lang", why }); });
    items.sort((a, b) => a.start - b.start);
    const clean = []; let last = -1;
    items.forEach(it => { if (it.start >= last) { clean.push(it); last = it.end; } });
    return clean;
  }
  function renderChecked(box, text, items) {
    box.replaceChildren();
    let pos = 0;
    items.forEach(it => {
      if (it.start > pos) box.append(document.createTextNode(text.slice(pos, it.start)));
      const mk = el("mark", { class: it.cls, title: it.why || "" }, text.slice(it.start, it.end));
      if (it.why) { mk.tabIndex = 0; mk.addEventListener("pointermove", e => showTip(e, it.cls === "ok" ? "✓ Checked" : it.cls === "bad" ? "✗ Not in the data" : "! Wording", [[null, "", it.why]])); mk.addEventListener("pointerleave", hideTip); }
      box.append(mk); pos = it.end;
    });
    if (pos < text.length) box.append(document.createTextNode(text.slice(pos)));
  }

  function renderReport(area, p) {
    const root = $("tab-report"); root.replaceChildren();
    const facts = factsFor(area, p);
    const key = `strep-pulse-writeup:${area.id}:${p}:${M.data_through}`;
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    const intro = el("section", { class: "card" });
    intro.append(el("h2", {}, "Write-up for the community"),
      el("p", { class: "sub" }, "AI writes the words. This page checks every number against the data. A person approves it before anyone else sees it."));
    root.append(intro);

    const steps = el("div", { class: "steps", style: "margin-top:12px" });
    // step 1 facts
    const s1 = el("section", { class: "card step" }); const h1 = el("h2"); h1.append(el("span", { class: "n" }, "1"), document.createTextNode("The facts (computed from the data)")); s1.append(h1);
    const ft = el("table", { class: "facts" }); facts.F.forEach(f => { const tr = el("tr"); tr.append(el("td", {}, f.label), el("td", { class: "num" }, fmtFact(f))); ft.append(tr); }); s1.append(ft);
    facts.ctx.forEach(c => s1.append(el("p", { class: "note" }, c)));
    // step 2 draft
    const s2 = el("section", { class: "card step" }); const h2 = el("h2"); h2.append(el("span", { class: "n" }, "2"), document.createTextNode("Draft the words")); s2.append(h2);
    s2.append(el("p", { class: "sub" }, "Copy the prompt into Claude (or the health service's approved AI tool), then paste its draft below. Only these facts go into the prompt: no person-level data."));
    const prompt = buildPrompt(area, p, facts);
    const row = el("div", { class: "btnrow" });
    const copyBtn = el("button", {}, "Copy prompt for Claude");
    const tmplBtn = el("button", { class: "secondary" }, "Use our plain-English draft");
    const copied = el("span", { class: "note" });
    copyBtn.onclick = async () => { try { await navigator.clipboard.writeText(prompt); copied.textContent = "Copied. Paste it into Claude."; } catch { copied.textContent = "Copy failed: select the prompt text below instead."; pd.open = true; } };
    row.append(copyBtn, tmplBtn, copied); s2.append(row);
    const pd = el("details", { class: "prompt" }); pd.append(el("summary", {}, "See exactly what the prompt says"), el("pre", {}, prompt)); s2.append(pd);
    const ta = el("textarea", { class: "draft", placeholder: "Paste the AI draft here, or write your own…", "aria-label": "Draft write-up" });
    ta.value = saved ? saved.text : (localStorage.getItem(key + ":draft") || "");
    s2.append(ta);
    tmplBtn.onclick = () => { ta.value = [...$("readout").querySelectorAll("p, li")].map(n => (n.tagName === "LI" ? "- " : "") + n.textContent).join("\n\n").replace(/\n\n- /g, "\n- "); update(); };
    steps.append(s1, s2); root.append(steps);

    // step 3 check + step 4 approve
    const s3 = el("section", { class: "card step", style: "margin-top:12px" }); const h3 = el("h2"); h3.append(el("span", { class: "n" }, "3"), document.createTextNode("Every number checked")); s3.append(h3);
    const sumLine = el("div", { class: "summary-line" }); const checked = el("div", { class: "checked", "aria-live": "polite" });
    s3.append(sumLine, checked, el("p", { class: "note" }, "Green: matches a fact above. Red: not in the data for this area and period, so fix or remove it. Yellow: wording to review. Dates are not checked."));
    const s4 = el("section", { class: "card step", style: "margin-top:12px" }); const h4 = el("h2"); h4.append(el("span", { class: "n" }, "4"), document.createTextNode("A person says yes")); s4.append(h4);
    const arow = el("div", { class: "btnrow" }); s4.append(arow);
    root.append(s3, s4);

    function update() {
      localStorage.setItem(key + ":draft", ta.value);
      const items = ta.value.trim() ? checkText(ta.value, facts) : [];
      renderChecked(checked, ta.value || "Nothing to check yet.", items);
      const ok = items.filter(i => i.cls === "ok").length, bad = items.filter(i => i.cls === "bad").length, lang = items.filter(i => i.cls === "lang").length;
      sumLine.replaceChildren(el("span", { class: "verdict v-good" }, `✓ ${ok} number${ok === 1 ? "" : "s"} match the data`), el("span", { class: "verdict " + (bad ? "v-bad" : "v-none") }, `✗ ${bad} not in the data`), el("span", { class: "verdict " + (lang ? "v-warn" : "v-none") }, `! ${lang} wording to review`));
      renderApprove(bad, lang, items);
    }
    function renderApprove(bad, lang) {
      arow.replaceChildren();
      const cur = JSON.parse(localStorage.getItem(key) || "null");
      if (cur && cur.text === ta.value) {
        arow.append(el("span", { class: "verdict v-good" }, `Approved by ${cur.by}, ${new Date(cur.at).toLocaleString("en-AU")}`));
        const pr = el("button", {}, "Print the one-page update"); pr.onclick = () => printOut(area, p, facts, cur); arow.append(pr);
        const wd = el("button", { class: "secondary" }, "Withdraw approval"); wd.onclick = () => { localStorage.removeItem(key); update(); }; arow.append(wd);
        return;
      }
      if (!ta.value.trim()) { arow.append(el("span", { class: "note" }, "Add a draft first.")); return; }
      if (bad) { arow.append(el("span", { class: "verdict v-bad" }, `Fix or remove the ${bad} number${bad > 1 ? "s" : ""} not in the data before this can be approved.`)); return; }
      const inp = el("input", { placeholder: "Your name or role", "aria-label": "Your name or role" }); inp.style.cssText = "font:inherit;font-size:13px;padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--surface-1);color:var(--text-primary)";
      let ack = null;
      if (lang) { ack = el("label", { class: "note" }); const cb = el("input", { type: "checkbox" }); ack.append(cb, document.createTextNode(` I've reviewed the ${lang} wording flag${lang > 1 ? "s" : ""}`)); ack.cb = cb; }
      const b = el("button", {}, "I have checked this: approve");
      b.onclick = () => { if (!inp.value.trim()) { inp.focus(); return; } if (ack && !ack.cb.checked) { ack.style.color = "#8a1c1c"; return; } localStorage.setItem(key, JSON.stringify({ by: inp.value.trim(), at: Date.now(), text: ta.value })); update(); };
      arow.append(inp); if (ack) arow.append(ack); arow.append(b);
      arow.append(el("span", { class: "note" }, "Only an approved write-up can be printed or shared."));
    }
    ta.addEventListener("input", update);
    update();
  }

  function printOut(area, p, facts, approval) {
    const pa = $("print-area"); pa.replaceChildren();
    const name = area.kind === "all" ? "All program communities" : area.name;
    pa.append(el("h1", {}, `Strep A testing update: ${name}`), el("div", { class: "meta" }, `${cap(periodText(p, facts.idx))}. Prepared with Strep A Pulse.`));
    const figs = el("div", { class: "figs" });
    const c = facts.cur;
    [["Strep A tests", cnt(area, c.tests)], ["Tests positive", c.posRate == null ? "–" : Math.round(c.posRate) + "%"], ["Days to treatment (average)", c.avgDays == null ? "–" : c.avgDays.toFixed(1)], ["Treated the same day", c.sameRate == null ? "–" : Math.round(c.sameRate) + "%"]]
      .forEach(([l, v]) => { const d = el("div"); d.append(el("b", {}, v), document.createTextNode(l)); figs.append(d); });
    pa.append(figs);
    approval.text.split(/\n{2,}/).forEach(par => pa.append(el("p", {}, par)));
    pa.append(el("p", { class: "meta" }, `Checked and approved by ${approval.by} on ${new Date(approval.at).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}. Every number was checked against the data. This data belongs to the community. Synthetic data for the Hack for Hearts hackathon: no real people or communities.`));
    window.print();
  }

  // =====================================================================
  // LIVE FEED: replay raw HL7 as if it were arriving now
  // =====================================================================
  function parseHL7(raw) {
    const seg = raw.split(/\r?\n|\r/).map(l => l.split("|"));
    const get = n => seg.filter(s => s[0] === n);
    const msh = get("MSH")[0], pid = get("PID")[0], ntes = get("NTE"), obx = get("OBX");
    const kv = Object.fromEntries((ntes[0]?.[3] || "").split(";").map(x => x.split("=")));
    const st = obx.find(o => o[2] === "ST"), hdr = obx.find(o => o[2] === "NM" && !(o[3] || "").includes("99_ROC"));
    const ctl = obx.find(o => o[2] === "NM" && (o[3] || "").includes("99_ROC"));
    const ts = s => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14)));
    const ct = ctl && ctl[5] && ctl[5] !== '""' ? +ctl[5] : null;
    return { id: msh[9], sent: ts(msh[6]), sample: pid[3], device: kv.Device, run: +kv.Run, result: (st?.[5] || "").trim(), ct,
      analysed: hdr && hdr[19] ? ts(hdr[19]) : null, abort: (ntes[1]?.[3] || "").split("; ")[1] || "" };
  }
  const L = { msgs: null, i: 0, t: null, playing: false, speed: 5, seen: new Set(), last: {}, fails: {}, alerts: {}, log: [], counts: { results: 0, pos: 0, dup: 0, failed: 0 }, raf: 0, lastPaint: 0 };
  function liveReset() {
    if (!L.msgs) L.msgs = FEED.messages.map((raw, k) => ({ raw, k, sent: parseHL7(raw).sent })).sort((a, b) => a.sent - b.sent || a.k - b.k);
    Object.assign(L, { i: 0, t: new Date(FEED.replay_from + "T00:00:00Z"), seen: new Set(), fails: {}, alerts: {}, log: [], history: [], counts: { results: 0, pos: 0, dup: 0, failed: 0 } });
    L.last = {}; for (const [d, x] of Object.entries(FEED.devices)) L.last[d] = x.last_before ? new Date(x.last_before) : null;
  }
  const localTime = (d, tz) => d.toLocaleString("en-AU", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  function logLine(kind, dev, text, when) { const D = FEED.devices[dev]; L.log.unshift({ kind, when: when || L.t, tz: D ? D.tz : "UTC", who: D ? D.community : "", text }); if (L.log.length > 200) L.log.pop(); }
  function step(toT) {
    while (L.i < L.msgs.length && L.msgs[L.i].sent <= toT) {
      const m = parseHL7(L.msgs[L.i].raw); L.i++;
      if (L.seen.has(m.id)) { L.counts.dup++; logLine("warn", m.device, `Duplicate message ignored: ${m.sample} was sent twice (same message ID). Counted once.`, m.sent); continue; }
      L.seen.add(m.id);
      const D = FEED.devices[m.device]; if (!D) { logLine("bad", m.device, `Message from an unknown analyser (${m.device}).`, m.sent); continue; }
      const gapDays = L.last[m.device] ? (m.analysed - L.last[m.device]) / 864e5 : null;
      if (L.alerts[m.device]) { logLine("good", m.device, `Analyser back: first result after ${Math.round(gapDays)} days of silence.`, m.sent); const h = L.history.find(x => x.dev === m.device && !x.to); if (h) h.to = m.analysed; delete L.alerts[m.device]; }
      L.last[m.device] = m.analysed;
      const r = m.result.toLowerCase(), valid = r === "detected" || r === "not detected";
      L.counts.results++;
      if (r === "detected") { L.counts.pos++; logLine("", m.device, `Strep A detected${m.ct != null ? ` (Ct ${m.ct.toFixed(1)})` : ""}, sample ${m.sample}. Clinic records treatment.`, m.analysed); }
      else if (valid) logLine("", m.device, `Not detected, sample ${m.sample}.`, m.analysed);
      else {
        L.counts.failed++; L.fails[m.device] = (L.fails[m.device] || 0) + 1;
        logLine("warn", m.device, `${m.result}${m.abort ? " (" + m.abort + ")" : ""}, sample ${m.sample}: repeat needed.`, m.analysed);
        if (L.fails[m.device] >= 2) logLine("bad", m.device, `${L.fails[m.device]} failed runs in a row on this analyser: check the tube lot and the device.`, m.analysed);
      }
      if (valid) L.fails[m.device] = 0;
      if (m.sent - m.analysed > 30 * 60e3) logLine("warn", m.device, `Result arrived ${Math.round((m.sent - m.analysed) / 60e3)} minutes late.`, m.sent);
    }
    // silence check: at least 3 weeks, and a gap this long would happen less than 1 time in 1,000 at this analyser's usual pace
    for (const [d, D] of Object.entries(FEED.devices)) {
      if (!D.per_day || !L.last[d] || L.alerts[d]) continue;
      const days = (toT - L.last[d]) / 864e5, expected = D.per_day * days;
      if (days >= 21 && Math.exp(-expected) < 0.001) { L.alerts[d] = { since: L.last[d], expected }; L.history.push({ dev: d, from: L.last[d], raised: toT, to: null }); logLine("bad", d, `No results for ${Math.round(days)} days. This analyser usually sends about ${Math.round(expected)} in that time. Check that it is working and connected.`, toT); }
    }
    L.t = toT;
  }

  let liveBuilt = false;
  const LV = {};
  function buildLive() {
    const root = $("tab-live"); root.replaceChildren();
    const head = el("section", { class: "card" });
    head.append(el("h2", {}, "Live analyser feed (replay)"), el("p", { class: "sub" }, `Replays the raw HL7 result messages from ${longDate(FEED.replay_from)} as if they were arriving now. The page parses each message itself, ignores resent duplicates, groups by clinic local time and raises an alert when an analyser goes quiet for longer than chance would explain. Each analyser's usual pace was learned from the ${Math.round(FEED.baseline_days / 30)} months before the replay.`));
    const ctr = el("div", { class: "live-controls" });
    LV.play = el("button", {}, "Play"); LV.reset = el("button", { class: "secondary" }, "Reset");
    LV.speed = el("select", { "aria-label": "Replay speed" }); [[1, "1 day a second"], [2, "2 days a second"], [5, "5 days a second"], [10, "10 days a second"]].forEach(([v, t]) => LV.speed.append(el("option", { value: v }, t))); LV.speed.value = String(L.speed);
    LV.clock = el("span", { class: "clock" }); LV.prog = el("span", { class: "note" });
    ctr.append(LV.play, LV.reset, LV.speed, LV.clock, LV.prog); head.append(ctr);
    LV.tiles = el("div", { class: "tiles" }); head.append(LV.tiles);
    root.append(head);
    const g = el("div", { class: "grid2" });
    const left = el("section", { class: "card" }); left.append(el("h2", {}, "Alerts")); LV.alerts = el("div"); left.append(LV.alerts);
    left.append(el("h2", { style: "margin-top:14px" }, "Analysers")); left.append(el("p", { class: "sub" }, "Alphabetical, not ranked. Red outline: silent for longer than chance explains.")); LV.clinics = el("div", { class: "clinics" }); left.append(LV.clinics);
    const right = el("section", { class: "card" }); right.append(el("h2", {}, "Messages as they arrive"), el("p", { class: "sub" }, "Times are clinic local time.")); LV.log = el("ul", { class: "log" }); right.append(LV.log);
    g.append(left, right); root.append(g);
    LV.play.onclick = () => { L.playing = !L.playing; LV.play.textContent = L.playing ? "Pause" : "Play"; if (L.playing) { L.prevFrame = performance.now(); L.raf = requestAnimationFrame(tick); } };
    LV.reset.onclick = () => { L.playing = false; LV.play.textContent = "Play"; liveReset(); paint(); };
    LV.speed.onchange = () => { L.speed = +LV.speed.value; };
    liveBuilt = true;
  }
  function tick(now) {
    if (!L.playing) return;
    const dt = Math.min(0.1, (now - L.prevFrame) / 1000); L.prevFrame = now;
    const to = new Date(L.t.getTime() + dt * L.speed * 864e5);
    const end = L.msgs.at(-1).sent;
    step(to > end ? end : to);
    if (to > end) { L.playing = false; LV.play.textContent = "Play"; logLine("", null, "End of the data.", end); }
    if (now - L.lastPaint > 120 || !L.playing) { paint(); L.lastPaint = now; }
    if (L.playing) L.raf = requestAnimationFrame(tick);
  }
  function paint() {
    if (!liveBuilt || window.TAB !== "live") return;
    LV.clock.textContent = L.t.toLocaleString("en-AU", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) + " UTC";
    LV.prog.textContent = `${L.i} of ${L.msgs.length} messages`;
    const c = L.counts, nAlerts = Object.keys(L.alerts).length;
    LV.tiles.replaceChildren(...[["Results received", fmtInt(c.results)], ["Strep A detected", c.results ? `${fmtInt(c.pos)} (${Math.round(100 * c.pos / Math.max(1, c.results - c.failed))}%)` : "0"], ["Duplicates caught", fmtInt(c.dup)], ["Silent analysers now", String(nAlerts)]]
      .map(([l, v]) => { const t = el("div", { class: "card tile" }); t.append(el("div", { class: "label" }, l), el("div", { class: "value" }, v)); return t; }));
    LV.alerts.replaceChildren();
    const act = Object.entries(L.alerts);
    if (!act.length) LV.alerts.append(el("p", { class: "note" }, "No analyser is silent for longer than chance would explain."));
    act.forEach(([d, a]) => { const D = FEED.devices[d]; const p = el("p", { style: "margin:4px 0" }); p.append(el("span", { class: "verdict v-bad" }, "! Silent"), document.createTextNode(` ${D.clinic}: no results for ${Math.round((L.t - L.last[d]) / 864e5)} days (usually about ${Math.round(D.per_day * (L.t - L.last[d]) / 864e5)} in that time).`)); LV.alerts.append(p); });
    if (L.history.length) {
      LV.alerts.append(el("p", { class: "note", style: "margin:10px 0 4px" }, "Alert history in this replay"));
      const ul = el("ul", { class: "log", style: "max-height:none" });
      L.history.forEach(h => { const D = FEED.devices[h.dev]; const li = el("li", { class: h.to ? "good" : "bad" }); const f = x => x.toLocaleDateString("en-AU", { timeZone: D.tz, day: "numeric", month: "short" }); li.append(el("span", { class: "t" }, `${f(h.from)} to ${h.to ? f(h.to) : "now"}`), el("span", {}, `${D.community}: silent ${Math.round(((h.to || L.t) - h.from) / 864e5)} days, alert raised ${f(h.raised)}${h.to ? ", back since" : ", still silent"}`)); ul.append(li); });
      LV.alerts.append(ul);
    }
    LV.clinics.replaceChildren(...Object.entries(FEED.devices).sort((a, b) => a[1].community.localeCompare(b[1].community)).map(([d, D]) => {
      const box = el("div", { class: "clinic" + (L.alerts[d] ? " alert" : "") });
      const ago = L.last[d] ? Math.floor((L.t - L.last[d]) / 864e5) : null;
      const st = el("div", { class: "st" }); const dot = el("span", { class: "dot" }); dot.style.background = L.alerts[d] ? "#dc3c3d" : "#0aac23";
      st.append(dot, document.createTextNode(L.alerts[d] ? `silent ${ago} days` : ago == null ? "no results yet" : ago === 0 ? "result today" : `last result ${ago} day${ago > 1 ? "s" : ""} ago`));
      box.append(el("b", {}, D.community), st); return box;
    }));
    LV.log.replaceChildren(...L.log.slice(0, 80).map(x => { const li = el("li", { class: x.kind }); li.append(el("span", { class: "t" }, localTime(x.when, x.tz)), el("span", {}, (x.who ? x.who + ": " : "") + x.text)); return li; }));
  }

  window.renderGold = function (area, p) {
    if (window.TAB === "report") renderReport(area, p);
    if (window.TAB === "live") { if (!L.msgs) liveReset(); if (!liveBuilt || !$("tab-live").firstChild) buildLive(); paint(); }
  };
})();
