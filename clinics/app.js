/* Clinic Network: clinics in one region see each other's Strep A activity at
   trend level, so a busy clinic can ask a neighbour for help.
   Plain JavaScript, no build step. Data comes from data.js (build_data.py).
   Requests, offers and sharing settings live in this browser only. */
(function () {
  const D = window.CLINIC_DATA;
  const S = window.CLINIC_STATE;
  const STORE = "clinic-network-v1";
  const byId = Object.fromEntries(D.clinics.map((c) => [c.id, c]));
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const ICONS = {
    up: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    down: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    steady: '<path d="M5 9h14M5 15h14"/>',
    few: '<circle cx="12" cy="12" r="8" stroke-dasharray="2 3.6"/>',
    off: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
    help: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>',
    offer: '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
    chart: '<path d="M4 5v14h16"/><path d="M7.5 14.5l3.5-4.5 3 3 5-6.5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    network: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><circle cx="12" cy="6" r="2.5"/><path d="M10.8 8.2l-3.5 6.5M13.2 8.2l3.5 6.5M8.5 17h7"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    left: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  const STATUS = {
    busier: { label: "Busier than usual", icon: "up" },
    usual: { label: "As usual", icon: "steady" },
    quieter: { label: "Quieter than usual", icon: "down" },
    small: { label: "Too few visits to say", icon: "few" },
  };
  const DEFAULT_SHARE = { level: true, counts: true, treatment: true };

  const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
  const state = {
    me: saved.me && byId[saved.me] ? saved.me : null,
    tab: "region",
    month: D.months.length - 1, // November 2025, the last full month
    win: "1",
    detail: null,
    sharing: saved.sharing || {},
    requests: saved.requests || [],
  };
  function save() {
    localStorage.setItem(STORE, JSON.stringify({ me: state.me, sharing: state.sharing, requests: state.requests }));
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const num = (n) => (n === null || n === undefined ? "–" : n < 0 ? "&lt;" + D.suppress_below : String(n));
  const monthLabel = (i) => {
    const [y, m] = D.months[i].split("-");
    return MONTH_NAMES[+m - 1] + " " + y;
  };
  const windowLabel = () => (state.win === "1" ? "this month" : "3 months to " + monthLabel(state.month));
  const shareOf = (id) => Object.assign({}, DEFAULT_SHARE, state.sharing[id] || {});
  const neighbours = () => D.clinics.filter((c) => c.region === byId[state.me].region); // already in name order
  const regionOf = (id) => D.regions.find((r) => r.id === byId[id].region);
  const at = (c, key, i) => c.w[state.win][key][i === undefined ? state.month : i];
  const openRequests = () => state.requests.filter((r) => r.region === byId[state.me].region);

  /* ---------- small charts ---------- */
  function sparkline(c) {
    const W = 220, H = 46, n = 12, top = 2.2;
    const start = Math.max(0, state.month - n + 1);
    const pts = [];
    for (let i = start; i <= state.month; i++) {
      const r = at(c, "ratio", i);
      if (r === null || r === undefined) continue;
      const x = ((i - start) / (n - 1)) * (W - 8) + 4;
      const y = H - 4 - (Math.min(r, top) / top) * (H - 8);
      pts.push([x, y]);
    }
    const base = H - 4 - (1 / top) * (H - 8);
    const colour = "var(--teal)";
    const last = pts[pts.length - 1];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Visits against this clinic's own usual, last 12 months">
      <line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--border-2)" stroke-dasharray="3 4"/>
      ${pts.length > 1 ? `<polyline fill="none" stroke="${colour}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((p) => p.join(",")).join(" ")}"/>` : ""}
      ${last ? `<circle cx="${last[0]}" cy="${last[1]}" r="3.6" fill="${colour}"/>` : ""}
    </svg>`;
  }

  function trendChart(c, showCounts) {
    const W = 880, H = 320, L = 44, R = 16, T = 16, B = 34;
    const w = +state.win;
    const idx = D.months.map((_, i) => i).filter((i) => i >= w - 1);
    const visits = idx.map((i) => at(c, "visits", i));
    const usual = idx.map((i) => at(c, "usual", i));
    const floor = D.suppress_below;
    const max = Math.max(10, ...visits, ...usual) * 1.12;
    const x = (i) => L + ((i - idx[0]) / (idx[idx.length - 1] - idx[0])) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const val = (v) => (v < 0 ? floor / 2 : v); // hidden counts sit in the "<5" band
    const line = (arr) => idx.map((i, k) => x(i) + "," + y(val(arr[k]))).join(" ");
    const ticks = [];
    const step = max > 60 ? 20 : max > 24 ? 10 : 5;
    for (let v = 0; v < max; v += step) ticks.push(v);
    const years = idx.filter((i) => D.months[i].endsWith("-01") || i === idx[0]);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visits over time against this clinic's own usual">
      <rect x="${L}" y="${y(floor)}" width="${W - L - R}" height="${y(0) - y(floor)}" fill="var(--band)"/>
      <text x="${W - R - 4}" y="${y(floor) + 14}" text-anchor="end">${showCounts ? "counts under " + floor + " are hidden" : "this clinic shares the shape of its trend, not the counts"}</text>
      ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border)"/>${showCounts ? `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>` : ""}`).join("")}
      ${years.map((i) => `<text x="${x(i)}" y="${H - 10}">${D.months[i].endsWith("-01") ? D.months[i].slice(0, 4) : ""}</text><line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}" stroke="var(--border)"/>`).join("")}
      <line x1="${x(state.month)}" x2="${x(state.month)}" y1="${T}" y2="${H - B}" stroke="var(--text)" stroke-dasharray="2 4"/>
      <polyline fill="none" stroke="var(--usual-line)" stroke-width="2.25" stroke-dasharray="6 5" points="${line(usual)}"/>
      <polyline fill="none" stroke="var(--teal)" stroke-width="3" stroke-linejoin="round" points="${line(visits)}"/>
      <circle cx="${x(state.month)}" cy="${y(val(at(c, "visits")))}" r="6" fill="var(--teal)" stroke="#fff" stroke-width="2"/>
    </svg>
    <div class="legend" style="flex-direction:row;gap:22px">
      <span><i style="background:var(--teal)"></i>Visits (${state.win === "1" ? "each month" : "rolling 3 months"})</span>
      <span><i style="background:var(--usual-line)"></i>This clinic's usual for the same time of year</span>
    </div>`;
  }

  function regionMap(list) {
    const W = 328, H = 250, P = 46, PX = 68;
    const lats = list.map((c) => c.lat), lons = list.map((c) => c.lon);
    const span = (a) => Math.max(Math.max(...a) - Math.min(...a), 0.01);
    const x = (c) => PX + ((c.lon - Math.min(...lons)) / span(lons)) * (W - 2 * PX);
    const y = (c) => P + ((Math.max(...lats) - c.lat) / span(lats)) * (H - 2 * P);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Clinics in this region by map position">
      <rect width="${W}" height="${H}" rx="14" fill="var(--sand)"/>
      ${list.map((c) => {
        const sharing = c.id === state.me || shareOf(c.id).level;
        const s = sharing ? at(c, "status") : "off";
        const col = s === "busier" ? "var(--busier)" : s === "quieter" ? "var(--quieter)" : s === "usual" ? "var(--usual)" : "#fff";
        const asked = openRequests().some((r) => r.from === c.id && r.status === "open");
        // put the label above the marker when a neighbour sits just below it
        const above = list.some((o) => o !== c && Math.abs(x(o) - x(c)) < 120 && y(o) - y(c) >= 0 && y(o) - y(c) < 30 && (y(o) > y(c) || o.id > c.id));
        const labelY = y(c) + (above ? -20 : 32);
        return `<g data-act="detail" data-id="${c.id}" style="cursor:pointer">
          ${asked ? `<circle cx="${x(c)}" cy="${y(c)}" r="20" fill="none" stroke="var(--accent)" stroke-width="1.75" stroke-dasharray="3 4"/>` : ""}
          <circle cx="${x(c)}" cy="${y(c)}" r="${c.id === state.me ? 13 : 11}" fill="${col}" stroke="${c.id === state.me ? "var(--text)" : "#fff"}" stroke-width="${c.id === state.me ? 3 : 2.5}"/>
          <text x="${x(c)}" y="${labelY}" text-anchor="middle" class="map-label">${esc(c.community)}</text>
        </g>`;
      }).join("")}
    </svg>`;
  }

  /* ---------- screens ---------- */
  function picker() {
    return `<section class="hero">
      <h1>See how the clinics around you are going. Share staff where they are needed.</h1>
      <p>Today each clinic sees only its own Strep A activity. Clinic Network shows every clinic in a region the same trend-level picture, never patient detail, so a busy clinic can ask a neighbour for help.</p>
    </section>
    <h2 style="font-size:22px">Which clinic are you at?</h2>
    <div class="regions">
      ${D.regions.map((r) => `<div class="region"><h3>${icon("pin")}${esc(r.name)}</h3>
        ${D.clinics.filter((c) => c.region === r.id).map((c) => `<button data-act="pick" data-id="${c.id}">${esc(c.clinic)}</button>`).join("")}
      </div>`).join("")}
    </div>`;
  }

  function chip(c) {
    if (c.id !== state.me && !shareOf(c.id).level) return `<span class="chip off">${icon("off")}Not sharing with the region</span>`;
    const s = at(c, "status");
    return `<span class="chip ${s}">${icon(STATUS[s].icon)}${STATUS[s].label}</span>`;
  }

  function stats(c) {
    const share = c.id === state.me ? DEFAULT_SHARE : shareOf(c.id);
    const hidden = `<b>–</b><small>not shared</small>`;
    const pct = at(c, "same_day_pct");
    return `<div class="stats">
      <div class="stat"><span>Visits</span>${share.counts ? `<b>${num(at(c, "visits"))}</b><small>usual ${num(at(c, "usual"))}</small>` : hidden}</div>
      <div class="stat"><span>Tests</span>${share.counts ? `<b>${num(at(c, "tests"))}</b>` : hidden}</div>
      <div class="stat"><span>Positives</span>${share.counts ? `<b>${num(at(c, "positives"))}</b>` : hidden}</div>
      <div class="stat"><span>Treated same day</span>${share.treatment ? `<b>${pct < 0 ? "–" : pct + "%"}</b>${pct < 0 ? "<small>too few to show</small>" : ""}` : hidden}</div>
    </div>`;
  }

  function tile(c) {
    const mine = c.id === state.me;
    const sharing = mine || shareOf(c.id).level;
    const asked = openRequests().find((r) => r.from === c.id && r.status === "open");
    const arranged = openRequests().find((r) => r.from === c.id && r.status === "matched");
    return `<article class="tile ${mine ? "mine" : ""} ${state.sel === c.id ? "sel" : ""}">
      <div class="tile-top"><h3>${esc(c.clinic)}</h3>${mine ? `<span class="you">Your clinic</span>` : ""}</div>
      <div class="row">${chip(c)}${sharing ? sparkline(c) : ""}</div>
      ${sharing ? stats(c) : `<p class="hint">This clinic has chosen not to share its trend with the region.</p>`}
      ${asked ? `<div class="flag">${icon("help")}<span>Asked for help: ${esc(asked.text)}</span></div>` : ""}
      ${arranged ? `<div class="flag done">${icon("check")}<span>Help arranged with ${esc(byId[arranged.offers.find((o) => o.accepted).from].clinic)}</span></div>` : ""}
      <div class="tile-actions">
        ${sharing ? `<button class="btn small" data-act="detail" data-id="${c.id}">${icon("chart")}View trend</button>` : ""}
        ${mine ? `<button class="btn small primary" data-act="tab" data-tab="help">${icon("help")}Ask for help</button>` : asked ? `<button class="btn small primary" data-act="tab" data-tab="help">${icon("offer")}Offer help</button>` : ""}
      </div>
    </article>`;
  }

  const regionSub = (list) => `${list.length} clinics in the Strep A program, in name order. ${monthLabel(state.month)}${state.win === "3" ? " and the two months before" : ""}.`;
  const stepperHtml = () => `<div class="stepper">
          <button data-act="step" data-by="-1" ${state.month <= +state.win - 1 ? "disabled" : ""} aria-label="Earlier month">${icon("left")}</button>
          <span class="month">${monthLabel(state.month)}</span>
          <button data-act="step" data-by="1" ${state.month >= D.months.length - 1 ? "disabled" : ""} aria-label="Later month">${icon("right")}</button>
        </div>`;

  /* ---------- 3D map (clinics/map). The flat SVG map stays as the fallback. ---------- */
  let map = null;
  let mapFailed = !window.ClinicMap;
  let mapSig = "";
  let mapShownFor = "";
  const mapHost = document.createElement("div");
  mapHost.className = "map-host";
  function syncMap() {
    const slot = document.querySelector("[data-map-slot]");
    if (!slot || mapFailed) { mapShownFor = ""; return; }
    slot.appendChild(mapHost); // moving the node keeps the WebGL canvas alive
    const sig = state.me + "|" + state.win + "|" + JSON.stringify(state.sharing);
    try {
      if (!map) {
        map = window.ClinicMap.mount(mapHost, {
          data: D, month: D.months[state.month], window: state.win, myClinicId: state.me, theme: "day", title: false,
          canSeeCounts: (c) => c.id === state.me || shareOf(c.id).counts,
          onSelect: (c) => { state.sel = c.id; refreshRegionParts(); },
          onMonthChange: (ym) => {
            const i = Math.max(D.months.indexOf(ym), +state.win - 1);
            if (i === state.month) return;
            state.month = i;
            refreshRegionParts(); // not a full render: the map's own slider may be mid-drag
          },
        });
        mapSig = sig;
        mapShownFor = state.me;
      } else {
        if (sig !== mapSig) { map.setMyClinic(state.me).setWindow(state.win); mapSig = sig; }
        map.setMonth(state.month);
        if (mapShownFor !== state.me) { map.focusRegion(byId[state.me].region); mapShownFor = state.me; }
      }
    } catch (err) {
      console.warn("3D map unavailable, using the flat map", err);
      mapFailed = true;
      map = null;
      render();
    }
  }
  function refreshRegionParts() {
    const tiles = document.querySelector(".tiles");
    if (!tiles || state.tab !== "region") return;
    const list = neighbours();
    tiles.innerHTML = list.map(tile).join("");
    const sub = document.querySelector("[data-region-sub]");
    if (sub) sub.textContent = regionSub(list);
    const stepper = document.querySelector(".stepper");
    if (stepper) stepper.outerHTML = stepperHtml();
  }

  /* ---------- Call families: a named person approves, then the alert goes out ---------- */
  // The wording and the suggested clinic come from call-message.js, shared with the script that records the voice.
  const callMessage = () => window.CallMessage.build(D, state.me, state.month, state.win).text;
  let callNote = null; // { ok, text } from the last send
  function callPanel() {
    const me = byId[state.me], st = at(me, "status");
    return `<div class="panel call-panel">
      <h2>Call families in ${esc(me.community)}</h2>
      <p class="call-hint">${st === "busier" ? `${esc(me.clinic)} is busier than usual in ${monthLabel(state.month)}.` : `${esc(me.clinic)} is not busier than usual in ${monthLabel(state.month)}. You can still send a message if you judge it is needed.`} Nothing is sent until you put your name to it. Families hear these words and nothing else: no counts, no names.</p>
      <form data-form="call">
        <label>What families will hear<textarea name="message" rows="5" maxlength="600">${esc(callMessage())}</textarea></label>
        <div class="call-row"><label>Approved by<input type="text" name="by" placeholder="Your name and role" required></label>
        <button class="btn primary" type="submit">Approve and call families</button></div>
      </form>
      <p class="call-listen" data-call-listen></p>
      ${callNote ? `<p class="call-note ${callNote.ok ? "ok" : "bad"}" role="status">${esc(callNote.text)}</p>` : ""}
      <div data-call-live>${liveBlock()}</div>
    </div>`;
  }

  // Live room (live/live-room.js): the QR code brings phones into the room from any network,
  // and the count says how many are in before anyone presses the button. ?room= picks the room.
  const live = { status: "connecting", phones: 0, room: null, link: null, qrSvg: null, qrFor: "", qrHtml: "" };
  Promise.all([import("../live/live-room.js"), import("../alerts/client/qr.js")]).then(([L, Q]) => {
    live.room = L.roomFromUrl();
    live.link = (communityId) => L.roomLink("../community/", live.room, communityId);
    live.qrSvg = Q.qrSvg;
    L.joinRoom(live.room, {
      role: "stage",
      onStatus: (s) => { live.status = s; paintLive(); },
      onPresence: (p) => { live.phones = p.phones; paintLive(); }
    });
    paintLive();
  }).catch(() => { live.status = "offline"; });
  function liveBlock() {
    if (!live.qrSvg || !state.me) return "";
    const link = live.link(state.me);
    if (live.qrFor !== link) { live.qrFor = link; live.qrHtml = live.qrSvg(link, { dark: "#1F2A2E" }); }
    const count = live.status === "live" ? `${live.phones} phone${live.phones === 1 ? "" : "s"} in the room`
      : live.status === "offline" ? "The live room cannot be reached: only family apps in this browser will ring."
      : live.status === "reconnecting" ? "Reconnecting to the live room…" : "Joining the live room…";
    return `<div class="call-live">${live.qrHtml}<div><b>Scan to join as a family phone</b>
      <p class="call-live-count ${live.status === "live" ? "ok" : ""}">${count}</p>
      <p class="call-live-link">Room ${esc(live.room)}</p></div></div>`;
  }
  function paintLive() {
    const el = document.querySelector("[data-call-live]");
    if (el) el.innerHTML = liveBlock();
  }
  // Where an alert relay may be running: this page's own server, or port 5199 on the same host.
  const relayBases = () => [location.origin, location.protocol + "//" + location.hostname + ":5199"];
  // Ask an address whether the relay is there. Give up after 1.5 s: on a static host (Vercel) port 5199
  // never answers, and without a limit the browser waits for minutes and the call button hangs on "Calling…".
  async function relayHealth(base) {
    try {
      const res = await fetch(base + "/alerts/health", { signal: AbortSignal.timeout(1500), cache: "no-store" });
      const body = res.ok ? await res.json() : null;
      return body && body.service === "palm-tree-family-alerts" ? body : null;
    } catch (err) { return null; }
  }
  // Say, before anyone presses the button, whether a family phone is listening for this community.
  // A call only rings phones that chose the same community, so a mismatch is the usual reason nothing rings.
  let checkingListeners = false;
  async function refreshListeners() {
    const el = document.querySelector("[data-call-listen]");
    if (!el || !state.me || checkingListeners) return;
    checkingListeners = true;
    try { await showListeners(); } finally { checkingListeners = false; }
  }
  async function showListeners() {
    const me = byId[state.me];
    for (const base of relayBases()) {
      try {
        const h = await relayHealth(base);
        if (!h) continue;
        const by = h.listeners || {}, here = by[me.id] || 0;
        const others = Object.keys(by).filter((id) => id !== me.id && id !== "*" && byId[id]).map((id) => byId[id]);
        const now = document.querySelector("[data-call-listen]");
        if (!now) return;
        now.className = "call-listen " + (here ? "ok" : "warn");
        const sig = me.id + "|" + here + "|" + others.map((o) => o.id).join(",");
        if (now.dataset.sig === sig) return;                     // nothing changed: leave the buttons alone
        now.dataset.sig = sig;
        now.innerHTML = here
          ? `${here} family phone${here === 1 ? " is" : "s are"} listening for ${esc(me.community)}. It will ring when you approve.`
          : `No family phone is listening for ${esc(me.community)}, so nothing will ring. ` +
            (others.length
              ? `The family app that is open is set to ${others.map((o) => esc(o.community)).join(", ")}. ` + others.map((o) => `<button type="button" class="btn small" data-act="pick" data-id="${o.id}">Switch to ${esc(o.clinic)}</button>`).join(" ")
              : "Open the family app, choose this community and tap Yes, call me.");
        return;
      } catch (err) { /* no alert server at this address */ }
    }
  }
  setInterval(refreshListeners, 4000);
  async function sendCall(message, by) {
    const me = byId[state.me];
    // One id for every route, so a phone that hears the alert from both the relay and the live room rings once.
    const alert = { id: "A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), communityId: me.id, communityName: me.community, clinicName: me.clinic, level: at(me, "status") === "busier" ? "much_more" : "more", message, approvedBy: by };
    // A recording exists for the unedited wording of the latest month. Edited words are read by the phone's own voice instead.
    const recorded = (window.CALL_VOICE || {})[window.CallMessage.hash(message)];
    if (recorded) alert.audio = recorded;
    let alerts;
    try { alerts = await import("../alerts/client/family-alerts.js"); }
    catch (err) { return { ok: false, text: "Could not load the alert module: " + err.message }; }
    const sent = `Sent at ${new Date().toLocaleTimeString()}, approved by ${by}. `;
    const liveText = (l) => l && l.ok ? `${l.phones} phone${l.phones === 1 ? "" : "s"} in the live room got it. ` : "The live room could not be reached. ";
    // The live room first, so phones ring at once; looking for a relay can take a few seconds where there is none.
    const livePromise = alerts.sendLiveAlert(alert);
    for (const base of relayBases()) {
      if (!(await relayHealth(base))) continue;   // no relay at this address: try the next
      try {
        const res = await fetch(base + "/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(alert) });
        const body = await res.json();
        if (!res.ok) return { ok: false, text: body.error || "The alert was refused." };
        const l = await livePromise;
        const real = (body.notifiers || []).includes("voice-call"), fail = (body.failed || []).find((f) => f.name === "voice-call");
        return { ok: !fail, text: sent +
          (real ? "A phone call is on its way. " : fail ? `The phone call did not go through: ${fail.error}. ` : "Real phone calls are switched off on this server. ") +
          `${body.listeners || 0} family app${body.listeners === 1 ? "" : "s"} on the relay rang. ` + liveText(l) };
      } catch (err) { /* no relay at this address: try the next */ }
    }
    try { // no relay: the live room reaches phones anywhere, and tabs in this browser ring too
      await alerts.triggerAlert({ ...alert, live: false });   // tabs in this browser; the room already has it
      return { ok: true, text: sent + liveText(await livePromise) + "Family apps open in this browser rang too. No phone call was made." };
    } catch (err) { return { ok: false, text: "Could not send: " + err.message }; }
  }

  function regionView() {
    const list = neighbours();
    const region = regionOf(state.me);
    const head = `<div class="head"><div><h1>${esc(region.name)}</h1><p data-region-sub>${regionSub(list)}</p></div></div>`;
    const rules = `<li>"Usual" is the clinic's own count for the same time in the other years, so the July to September dip is allowed for.</li>
          <li>Trends only. No patient records, no diagnoses.</li>
          <li>Counts under ${D.suppress_below} show as "&lt;${D.suppress_below}".</li>
          <li>Quieter does not mean less disease: it can be access, staffing or a data gap. Ask the clinic.</li>`;
    if (!mapFailed) {
      return `${head}
      <div class="map-slot" data-map-slot></div>
      ${callPanel()}
      <div class="tiles wide" style="grid-template-columns:repeat(${list.length}, minmax(0, 1fr))">${list.map(tile).join("")}</div>
      <div class="panel notes"><ul class="rules">${rules}</ul></div>`;
    }
    return `${head}
    <div class="grid">
      <aside class="panel">
        <h2>Where the clinics are</h2>
        ${regionMap(list)}
        <div class="legend">
          <span><i style="background:var(--busier)"></i>Busier than usual: at least 25% more visits</span>
          <span><i style="background:var(--usual)"></i>As usual</span>
          <span><i style="background:var(--quieter)"></i>Quieter than usual: at least 25% fewer visits</span>
        </div>
        <ul class="rules">${rules}</ul>
      </aside>
      <div class="tiles">${list.map(tile).join("")}</div>
    </div>`;
  }

  function detailView() {
    const c = byId[state.detail || state.me];
    const mine = c.id === state.me;
    const share = mine ? DEFAULT_SHARE : shareOf(c.id);
    const pct = at(c, "same_day_pct");
    const others = neighbours();
    return `<div class="head">
      <div><h1>${esc(c.clinic)}</h1><p>${esc(c.community)} · ${esc(regionOf(c.id).name)}${c.poct_start ? " · point-of-care testing since " + monthLabel(D.months.indexOf(c.poct_start.slice(0, 7))) : ""}</p></div>
      <div class="spacer"></div>
      <label class="as">Clinic <select data-act="detail-select">${others.map((o) => `<option value="${o.id}" ${o.id === c.id ? "selected" : ""}>${esc(o.clinic)}${o.id === state.me ? " (yours)" : ""}</option>`).join("")}</select></label>
    </div>
    ${!share.level ? `<div class="empty">This clinic has chosen not to share its trend with the region.</div>` : `
    <div class="big-stats">
      <div class="panel"><span>Activity, ${windowLabel()}</span><div style="margin-top:8px">${chip(c)}</div></div>
      <div class="panel"><span>Visits</span>${share.counts ? `<b>${num(at(c, "visits"))}</b><small>usual for this time of year: ${num(at(c, "usual"))}</small>` : `<b>–</b><small>not shared</small>`}</div>
      <div class="panel"><span>Tests · positives</span>${share.counts ? `<b>${num(at(c, "tests"))} · ${num(at(c, "positives"))}</b>` : `<b>–</b><small>not shared</small>`}</div>
      <div class="panel"><span>Treated same day</span>${share.treatment ? `<b>${pct < 0 ? "–" : pct + "%"}</b><small>${pct < 0 ? "too few treated to show" : "of people treated"}</small>` : `<b>–</b><small>not shared</small>`}</div>
    </div>
    <div class="detail-grid">
      <div class="panel"><h2>Visits against this clinic's own usual, 2023 to 2025</h2>${trendChart(c, share.counts)}</div>
      <div class="panel">
        <h2>How to read this</h2>
        <ul class="rules" style="margin-top:0">
          <li>The solid line is what the clinic saw. The dashed line is what it usually sees at that time of year.</li>
          <li>A clinic is only ever compared with its own history, never ranked against another clinic.</li>
          <li>December 2025 is a half month, so the trend stops at November 2025.</li>
        </ul>
        <div class="tile-actions" style="margin-top:14px">
          ${mine ? `<button class="btn primary" data-act="tab" data-tab="help">${icon("help")}Ask for help</button>` : `<button class="btn primary" data-act="tab" data-tab="help">Go to the help board</button>`}
        </div>
      </div>
    </div>`}
    ${mine ? followupPanel(c) : ""}`;
  }

  /* ---------- follow-up list: the clinic's own positives not treated at the visit ---------- */
  const DAY = 86400000;
  const monthEnd = (i) => { const [y, m] = D.months[i].split("-"); return new Date(Date.UTC(+y, +m, 0)); };
  const fmtDate = (s) => new Date(s + "T00:00:00Z").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  function followupPanel(c) {
    const end = monthEnd(state.month);
    const from = new Date(end - 55 * DAY);
    const rows = (S.followup[c.id] || [])
      .map(([visit, pid, treated]) => ({ visit, pid, treated: treated && new Date(treated + "T00:00:00Z") <= end ? treated : "" }))
      .filter((r) => { const d = new Date(r.visit + "T00:00:00Z"); return d >= from && d <= end; })
      .map((r) => Object.assign(r, { days: Math.round(((r.treated ? new Date(r.treated + "T00:00:00Z") : end) - new Date(r.visit + "T00:00:00Z")) / DAY) }))
      .sort((a, b) => (a.treated ? 1 : 0) - (b.treated ? 1 : 0) || b.days - a.days);
    const waiting = rows.filter((r) => !r.treated).length;
    return `<div class="panel followup">
      <h2>Follow-up list <span class="you" style="vertical-align:middle">${icon("lock")}Your clinic only</span></h2>
      <p class="hint" style="margin-top:0">Positive Strep A tests not treated at the same visit, in the 8 weeks to the end of ${monthLabel(state.month)}. ${waiting ? `<b>${waiting} still waiting</b> for treatment.` : "Nobody is still waiting."} This list stays in your clinic and is never shared with the region.</p>
      ${rows.length ? `<table class="fu"><thead><tr><th>Tested</th><th>Person</th><th>Status</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.treated ? "" : "wait"}"><td>${fmtDate(r.visit)}</td><td>${esc(r.pid)}</td><td>${r.treated ? `Treated ${fmtDate(r.treated)}, ${r.days} days later` : `<b>Still waiting, ${r.days} days</b>`}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No positive tests waiting for treatment in these 8 weeks.</div>`}
    </div>`;
  }

  /* ---------- State view: every region, from the program totals ---------- */
  const share = (p, t) => (t >= 20 && p >= 0 ? (100 * p) / t : null);
  function regionTotals(r, i) {
    const w = +state.win;
    let t = 0, p = 0;
    for (let k = i - w + 1; k <= i; k++) { t += Math.max(0, S.regions[r].tests[k]); p += Math.max(0, S.regions[r].positives[k]); }
    return { t, p };
  }
  function riseLikely(r) {
    // Stand-in until rainfall is added: is next month, in past years, a higher-positive month for this region?
    const next = (+D.months[state.month].slice(5)) % 12 + 1;
    if (![12, 1, 2, 3].includes(next)) return null;
    let st = 0, sp = 0, at = 0, ap = 0;
    for (let k = 0; k <= state.month; k++) {
      const t = Math.max(0, S.regions[r].tests[k]), p = Math.max(0, S.regions[r].positives[k]);
      at += t; ap += p;
      if (+D.months[k].slice(5) === next) { st += t; sp += p; }
    }
    const a = share(sp, st), b = share(ap, at);
    return a !== null && b !== null && a - b >= 5 ? { a: Math.round(a), b: Math.round(b), n: st } : null;
  }
  function stateView() {
    const i = state.month;
    const rows = D.regions.map((r) => {
      const now = regionTotals(r.id, i);
      const past = D.months.map((_, k) => k).filter((k) => k !== i && (k - i) % 12 === 0 && k >= +state.win - 1).map((k) => regionTotals(r.id, k));
      const usual = past.reduce((s, x) => ({ t: s.t + x.t, p: s.p + x.p }), { t: 0, p: 0 });
      const sh = share(now.p, now.t), us = share(usual.p, usual.t);
      const clinics = D.clinics.filter((c) => c.region === r.id);
      const busier = clinics.filter((c) => at(c, "status") === "busier").length;
      return { r, now, sh, us, above: sh !== null && us !== null && sh - us >= 5, busier, n: clinics.length, rise: riseLikely(r.id) };
    });
    const nextName = MONTH_NAMES[(+D.months[i].slice(5)) % 12];
    return `<div class="head"><div><h1>State view</h1><p>All ${D.regions.length} regions in the Strep A program, ${windowLabel()}. For the health department: where to send support next.</p></div></div>
    <div class="panel"><table class="fu state"><thead><tr><th>Region</th><th>Tests</th><th>Positive</th><th>Usual for this time of year</th><th>Clinics busier than usual</th><th>${nextName}, from past years</th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="${x.above ? "wait" : ""}"><td><b>${esc(x.r.name)}</b><small>${esc(x.r.jurisdiction)}</small></td>
        <td>${num(x.now.t < D.suppress_below ? -1 : x.now.t)}</td>
        <td>${x.sh === null ? "–" : Math.round(x.sh) + "%"}${x.above ? ` <span class="chip busier">${icon("up")}Above usual</span>` : ""}</td>
        <td>${x.us === null ? "–" : Math.round(x.us) + "%"}</td>
        <td>${x.busier} of ${x.n}</td>
        <td>${x.rise ? `<span class="chip busier">${icon("up")}Rise likely</span><small>${x.rise.a}% in past ${nextName}s vs ${x.rise.b}% overall</small>` : `<span class="hint">No sign</span>`}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="panel notes"><ul class="rules">
      <li>"Positive" is the share of tests that found Strep A. "Above usual" means at least 5 points above the region's own share for the same time in the other years, with at least 20 tests. Shown only with 20 or more tests.</li>
      <li>"Clinics busier than usual" uses the same rule as My region: at least 25% more visits than the clinic's own usual.</li>
      <li>"Rise likely" is a stand-in until Bureau of Meteorology rainfall is added: it flags a region when next month is in the wet season (December to March) and that month's positive share in past years was at least 5 points above the region's overall share. It has no statistical test.</li>
      <li>Regions are listed in order, never ranked. Counts under ${D.suppress_below} show as "&lt;${D.suppress_below}".</li>
    </ul></div>`;
  }

  function requestCard(r) {
    const mine = r.from === state.me;
    const offered = r.offers.some((o) => o.from === state.me);
    return `<article class="req ${r.status === "matched" ? "matched" : ""}">
      <h3>${esc(byId[r.from].clinic)} ${mine ? `<span class="you" style="vertical-align:middle">Your clinic</span>` : ""}</h3>
      <div class="meta">Asked in ${esc(r.month)} · ${r.status === "matched" ? `<span class="ok">${icon("check")}Help arranged</span>` : "Open"}</div>
      <div style="font-size:19px">${esc(r.text)}</div>
      ${r.offers.map((o, k) => `<div class="offer"><span class="who">${esc(byId[o.from].clinic)}</span><span>${esc(o.note)}</span><span class="spacer"></span>
        ${o.accepted ? `<span class="ok">${icon("check")}Accepted</span>` : mine && r.status === "open" ? `<button class="btn small primary" data-act="accept" data-req="${r.id}" data-offer="${k}">Accept</button>` : `<span class="hint">Offered</span>`}</div>`).join("")}
      ${!mine && r.status === "open" && !offered ? `<form class="inline" data-form="offer" data-req="${r.id}"><input type="text" name="note" value="We can send 1 nurse for 3 days" aria-label="What you can offer"><button class="btn primary">${icon("offer")}Offer help</button></form>` : ""}
      ${mine && r.status === "open" && !r.offers.length ? `<p class="hint" style="margin:10px 0 0">Shared with the ${neighbours().length - 1} other clinics in your region. Offers will show here.</p>` : ""}
      ${mine ? `<div style="margin-top:10px"><button class="btn small ghost" data-act="withdraw" data-req="${r.id}">Withdraw request</button></div>` : ""}
    </article>`;
  }

  function helpView() {
    const reqs = openRequests();
    const me = byId[state.me];
    return `<div class="head"><div><h1>Help board</h1><p>${esc(regionOf(state.me).name)}. Requests and offers between clinics. Nothing here names a patient.</p></div></div>
    <div class="board">
      <div>${reqs.length ? reqs.map(requestCard).join("") : `<div class="empty">No requests in this region yet. If your clinic is stretched, ask your neighbours.</div>`}</div>
      <aside class="panel">
        <h2>Ask for help</h2>
        <p class="hint" style="margin-top:0">${esc(me.clinic)} is ${STATUS[at(me, "status")].label.toLowerCase()} (${windowLabel()}).</p>
        <form class="stack" data-form="ask">
          <label>What do you need?
            <select name="need"><option>extra staff</option><option>a trained analyser operator</option><option>test cartridges</option><option>a visiting skin-health team</option></select></label>
          <label>How many? <input type="number" name="count" min="1" max="20" value="2"></label>
          <label>What for? <input type="text" name="what" value="skin-sore clinics"></label>
          <label>When? <input type="text" name="when" value="next week"></label>
          <button class="btn primary">${icon("help")}Post to the region</button>
        </form>
      </aside>
    </div>`;
  }

  function sharingView() {
    const me = byId[state.me];
    const s = shareOf(state.me);
    const item = (key, title, text) => `<label class="toggle"><input type="checkbox" data-act="share" data-key="${key}" ${s[key] ? "checked" : ""} ${key !== "level" && !s.level ? "disabled" : ""}><span><b>${title}</b><span>${text}</span></span></label>`;
    return `<div class="head"><div><h1>What ${esc(me.clinic)} shares</h1><p>Set by your clinic, for the ${neighbours().length - 1} other clinics in ${esc(regionOf(state.me).name)}. You can change it at any time.</p></div></div>
    <div class="panel share">
      ${item("level", "Activity level and trend line", "Busier, as usual or quieter than your own usual, plus the line. Turn this off and neighbours see only that you are not sharing.")}
      ${item("counts", "Monthly counts", "Visits, tests and positives for the month. Counts under " + D.suppress_below + " always show as \"&lt;" + D.suppress_below + "\".")}
      ${item("treatment", "Share treated the same day", "The percentage of people treated on the day of their visit.")}
      <div class="toggle locked"><span class="lock">${icon("lock")}</span><span><b>Patient records <span class="never">Never shared</span></b><span>No names, ages, visit dates or test results for a person leave your clinic.</span></span></div>
      <div class="toggle locked"><span class="lock">${icon("lock")}</span><span><b>Diagnoses <span class="never">Never shared</span></b><span>This app is for planning staff and supplies, not for diagnosis or triage.</span></span></div>
    </div>
    <p class="hint share" style="margin-top:14px">These figures belong to the communities they describe. Decisions about sharing them should be made with those communities.</p>`;
  }

  function render() {
    const app = document.getElementById("app");
    const top = `<header class="top">
      <div class="brand"><span class="logo">${icon("network")}</span><b>Strep A Connect</b><span class="app-name">Clinic Network</span></div>
      <span class="synthetic">Synthetic data</span>
      <div class="spacer"></div>
      ${state.me ? `<label class="as">Viewing as <select data-act="switch">${D.regions.map((r) => `<optgroup label="${esc(r.name)}">${D.clinics.filter((c) => c.region === r.id).map((c) => `<option value="${c.id}" ${c.id === state.me ? "selected" : ""}>${esc(c.clinic)}</option>`).join("")}</optgroup>`).join("")}</select></label>` : ""}
    </header>`;
    let body;
    if (!state.me) body = picker();
    else {
      const open = openRequests().filter((r) => r.status === "open").length;
      const tab = (id, label, extra) => `<button class="${state.tab === id ? "on" : ""}" data-act="tab" data-tab="${id}">${label}${extra || ""}</button>`;
      body = `<nav class="controls">
        <div class="tabs">${tab("region", "My region")}${tab("detail", "Clinic trend")}${tab("help", "Help board", open ? `<span class="count">${open}</span>` : "")}${tab("sharing", "What we share")}${tab("state", "State view")}</div>
        <div class="spacer"></div>
        <div class="seg" role="group" aria-label="Window">
          <button class="${state.win === "1" ? "on" : ""}" data-act="win" data-win="1">1 month</button>
          <button class="${state.win === "3" ? "on" : ""}" data-act="win" data-win="3">3 months</button>
        </div>
        ${stepperHtml()}
      </nav>
      ${state.tab === "region" ? regionView() : state.tab === "detail" ? detailView() : state.tab === "help" ? helpView() : state.tab === "state" ? stateView() : sharingView()}`;
    }
    app.innerHTML = `<div class="wrap">${top}${body}
      <footer class="foot"><span class="synthetic">Synthetic data</span><span>Hack for Hearts 2026 demo. Not real clinics or patients. Requests, offers and sharing settings are kept in this browser only.</span><span class="spacer"></span>${state.me ? `<button class="btn small ghost" data-act="reset">Reset demo</button>` : ""}</footer></div>`;
    syncMap();
    refreshListeners();
  }

  /* ---------- events ---------- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || el.tagName === "SELECT" || el.tagName === "INPUT") return;
    const a = el.dataset.act;
    let arc = null;
    if (a === "pick") { state.me = el.dataset.id; state.tab = "region"; }
    else if (a === "tab") { state.tab = el.dataset.tab; if (state.tab === "detail" && !state.detail) state.detail = state.me; }
    else if (a === "detail") { state.detail = el.dataset.id; state.tab = "detail"; }
    else if (a === "win") { state.win = el.dataset.win; state.month = Math.max(state.month, +state.win - 1); }
    else if (a === "step") state.month = Math.min(D.months.length - 1, Math.max(+state.win - 1, state.month + +el.dataset.by));
    else if (a === "accept") {
      const r = state.requests.find((q) => q.id === el.dataset.req);
      r.offers[+el.dataset.offer].accepted = true;
      r.status = "matched";
      if (map && !mapFailed) { arc = [r.offers[+el.dataset.offer].from, r.from]; state.tab = "region"; } // show the help travelling on the map
    } else if (a === "withdraw") { state.requests = state.requests.filter((q) => q.id !== el.dataset.req); if (map) map.clearHelpArcs(); }
    else if (a === "reset") { state.requests = []; state.sharing = {}; state.me = null; state.detail = null; state.sel = null; state.tab = "region"; if (map) map.clearHelpArcs(); }
    else return;
    save();
    render();
    if (arc && map) map.showHelpArc(arc[0], arc[1], { label: "Help on the way", arrivedLabel: "Help arranged" });
    if (a !== "step" && a !== "win") window.scrollTo(0, 0);
  });

  document.addEventListener("change", (e) => {
    const el = e.target;
    const a = el.dataset.act;
    if (a === "switch") { callNote = null; state.me = el.value; state.detail = null; state.sel = null; state.tab = "region"; }
    else if (a === "detail-select") state.detail = el.value;
    else if (a === "share") state.sharing[state.me] = Object.assign(shareOf(state.me), { [el.dataset.key]: el.checked });
    else return;
    save();
    render();
  });

  document.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    const v = Object.fromEntries(new FormData(f));
    if (f.dataset.form === "call") {
      if (!v.by.trim() || !v.message.trim()) return;
      const btn = f.querySelector("button"); btn.disabled = true; btn.textContent = "Calling…";
      sendCall(v.message.trim(), v.by.trim()).then((note) => { callNote = note; render(); });
      return;
    }
    if (f.dataset.form === "ask") {
      const text = `${v.count} × ${v.need}${v.what.trim() ? " for " + v.what.trim() : ""}${v.when.trim() ? ", " + v.when.trim() : ""}`;
      state.requests.unshift({ id: "q" + Date.now(), region: byId[state.me].region, from: state.me, text, month: monthLabel(state.month), status: "open", offers: [] });
    } else if (f.dataset.form === "offer") {
      if (!v.note.trim()) return;
      state.requests.find((q) => q.id === f.dataset.req).offers.push({ from: state.me, note: v.note.trim(), accepted: false });
    }
    save();
    render();
  });

  render();
})();
