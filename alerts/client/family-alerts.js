/**
 * Family alert call: a small, framework-free module.
 *
 * A clinic person approves an alert for a community; every phone that has the app
 * open and has opted in for that community gets a simulated incoming call with a
 * short spoken message. No accounts, no keys, no real phone numbers.
 *
 *   import { subscribe, mountIncomingCall, triggerAlert } from "./family-alerts.js";
 *
 * Transport: the relay in alerts/server (Server-Sent Events) when it is running,
 * and always a BroadcastChannel, so a trigger in one browser tab rings another tab
 * of the same origin even with no server at all.
 *
 * @typedef {Object} FamilyAlert
 * @property {string} id
 * @property {string} communityId
 * @property {string} [communityName]
 * @property {string} clinicName
 * @property {string} level         e.g. "much_more"
 * @property {string} message       plain words, no diagnosis
 * @property {string} approvedBy    the named clinic person who approved sending
 * @property {string} sentAt        ISO time
 * @property {boolean} synthetic    always true in this demo
 */

export const DEFAULT_RELAY_PORT = 5199;
export const CHANNEL_NAME = "palm-tree-family-alerts";
const SERVICE = "palm-tree-family-alerts";
const MAX_MESSAGE = 600;

/* ------------------------------------------------------------------ wording */

/**
 * The suggested alert text. Plain and warm, no diagnosis, one clear action.
 * @param {{clinicName: string, communityName: string, poct?: boolean}} p
 */
export function defaultMessage(p) {
  const test = p.poct === false
    ? "The clinic takes a swab and sends it to a lab, so come in early and care can start sooner."
    : "The test takes about an hour and treatment can start the same day.";
  return "Hello, this is " + p.clinicName + ". Skin sores and sore throats from Strep A are " +
    "more common than usual in " + p.communityName + " right now. If your child has a sore " +
    "or a sore throat, please bring them in today. " + test;
}

/* ------------------------------------------------------------------ relay */

let configuredRelay = null;
let relayCache = { at: 0, base: null };

/** Point the module at a relay, e.g. configure({ relayUrl: "http://192.168.1.20:5199" }). */
export function configure(options) {
  configuredRelay = options && options.relayUrl ? String(options.relayUrl).replace(/\/$/, "") : null;
  relayCache = { at: 0, base: null };
}

function relayCandidates(explicit) {
  const list = [];
  const add = function (u) { if (u && list.indexOf(u) < 0) { list.push(String(u).replace(/\/$/, "")); } };
  add(explicit);
  add(configuredRelay);
  if (typeof window !== "undefined") {
    add(window.PALM_TREE_ALERTS_RELAY);
    const loc = window.location;
    if (loc && /^https?:$/.test(loc.protocol)) {
      add(loc.origin);                                              // app served by the relay or a Vite plugin
      add(loc.protocol + "//" + loc.hostname + ":" + DEFAULT_RELAY_PORT);
    } else {
      add("http://localhost:" + DEFAULT_RELAY_PORT);
    }
  }
  return list;
}

async function probe(base) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, 1500);
    const res = await fetch(base + "/alerts/health", { signal: ctl.signal, cache: "no-store" });
    clearTimeout(timer);
    if (!res.ok) { return null; }
    const body = await res.json();
    return body && body.service === SERVICE ? body : null;
  } catch (err) {
    return null;
  }
}

/**
 * Find a running relay. Resolves to its base URL, or null when there is none
 * (the module then works between tabs of one browser only).
 * @param {string} [explicit]
 * @param {boolean} [fresh] skip the short cache
 * @returns {Promise<string|null>}
 */
export async function findRelay(explicit, fresh) {
  if (!fresh && Date.now() - relayCache.at < 3000) { return relayCache.base; }
  let found = null;
  for (const base of relayCandidates(explicit)) {
    if (await probe(base)) { found = base; break; }
  }
  relayCache = { at: Date.now(), base: found };
  return found;
}

/**
 * Relay status for a clinic-side page: how many phones are listening per community.
 * @returns {Promise<null|{base: string, listeners: Object<string, number>, total: number, lanUrls: string[]}>}
 */
export async function relayStatus(explicit) {
  const base = await findRelay(explicit);
  if (!base) { return null; }
  const body = await probe(base);
  if (!body) { relayCache = { at: 0, base: null }; return null; }
  return { base: base, listeners: body.listeners || {}, total: body.total || 0, lanUrls: body.lanUrls || [] };
}

function openChannel() {
  try { return typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null; }
  catch (err) { return null; }
}

function newId() {
  // crypto.randomUUID is not available on plain http LAN addresses, so do not rely on it.
  return "A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* ------------------------------------------------------------------ subscribe */

/**
 * Listen for alert calls for one community. Call this only after the family opted in.
 * @param {{communityId: string, onCall: (alert: FamilyAlert, info: {via: string}) => void,
 *          relayUrl?: string, onStatus?: (status: "relay"|"tab-only"|"reconnecting") => void}} options
 * @returns {() => void} unsubscribe
 */
export function subscribe(options) {
  const communityId = options.communityId;
  const seen = new Set();
  let closed = false;
  let source = null;
  let retry = null;

  let liveUp = false;
  // With the live room connected, a missing relay no longer means "this device only".
  const status = function (s) {
    if (closed || !options.onStatus) { return; }
    options.onStatus(liveUp && (s === "tab-only" || s === "reconnecting") ? "live" : s);
  };
  const deliver = function (alert, via) {
    if (closed || !alert || !alert.id || seen.has(alert.id)) { return; }
    if (communityId !== "*" && alert.communityId !== communityId) { return; }
    seen.add(alert.id);
    options.onCall(alert, { via: via });
  };

  const channel = openChannel();
  if (channel) {
    channel.onmessage = function (e) {
      if (e.data && e.data.type === "alert") { deliver(e.data.alert, "broadcast"); }
    };
  }

  // Live room (live/live-room.js): reaches this phone on any network, no relay needed.
  // The room comes from the address (?room=...), which the clinic's QR code sets.
  let live = null;
  import(LIVE_MODULE).then(function (m) {
    if (closed) { return; }
    live = m.joinRoom(m.roomFromUrl(), {
      role: "phone",
      onEvent: function (evt) { if (evt.type === "family-alert") { deliver(evt.data, "live"); } },
      onStatus: function (s) { liveUp = s === "live"; if (liveUp) { status("live"); } }
    });
  }).catch(function () { /* no live room: the relay and tabs still work */ });

  const connect = async function () {
    if (closed) { return; }
    const base = await findRelay(options.relayUrl, true);
    if (closed) { return; }
    if (!base || typeof EventSource !== "function") {
      status("tab-only");
      retry = setTimeout(connect, 4000);          // the relay may be started later
      return;
    }
    source = new EventSource(base + "/alerts/stream?community=" + encodeURIComponent(communityId));
    source.addEventListener("alert", function (e) {
      try { deliver(JSON.parse(e.data), "relay"); } catch (err) { /* ignore a bad frame */ }
    });
    source.onopen = function () { status("relay"); };
    source.onerror = function () {
      if (source && source.readyState === 2) {    // closed for good: start over
        source = null;
        status("tab-only");
        retry = setTimeout(connect, 4000);
      } else {
        status("reconnecting");
      }
    };
  };
  connect();

  return function unsubscribe() {
    closed = true;
    clearTimeout(retry);
    if (source) { source.close(); }
    if (channel) { channel.close(); }
    if (live) { live.leave(); }
  };
}

/* ------------------------------------------------------------------ live room */

const LIVE_MODULE = new URL("../../live/live-room.js", import.meta.url).href;
let stageRoom = null;

/**
 * Send an alert to every phone in the live room (see live/live-room.js), on any network.
 * triggerAlert does this for you; call it yourself only after posting to a relay directly.
 * @param {FamilyAlert} alert an alert with an id (the same id the relay got, so no phone rings twice)
 * @returns {Promise<{ok: boolean, phones?: number, room?: string, error?: string}>}
 */
export async function sendLiveAlert(alert) {
  try {
    const m = await import(LIVE_MODULE);
    if (!stageRoom) { stageRoom = m.joinRoom(m.roomFromUrl(), { role: "stage" }); }
    const out = await stageRoom.send("family-alert", alert);
    return { ok: out.ok, phones: out.phones, room: stageRoom.room, error: out.ok ? undefined : out.live };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/* ------------------------------------------------------------------ trigger */

/**
 * Send an alert call to every opted-in phone for a community.
 * A named clinic person must approve: `approvedBy` is required.
 * @param {{id?: string, communityId: string, communityName?: string, clinicName: string, level?: string,
 *          message: string, approvedBy: string, audio?: string, relayUrl?: string, live?: boolean}} input
 * @returns {Promise<{alert: FamilyAlert, via: "relay"|"broadcast", listeners: number|null}>}
 */
export async function triggerAlert(input) {
  const text = function (v) { return typeof v === "string" ? v.trim() : ""; };
  if (!text(input.approvedBy)) { throw new Error("A named clinic person must approve before an alert is sent."); }
  if (!text(input.communityId)) { throw new Error("Choose a community."); }
  if (!text(input.clinicName)) { throw new Error("The clinic name is missing."); }
  if (!text(input.message)) { throw new Error("The message is empty."); }
  if (text(input.message).length > MAX_MESSAGE) { throw new Error("Keep the message under " + MAX_MESSAGE + " characters."); }

  /** @type {FamilyAlert} */
  const alert = {
    id: text(input.id) || newId(),
    communityId: text(input.communityId),
    communityName: text(input.communityName) || undefined,
    clinicName: text(input.clinicName),
    level: text(input.level) || "more",
    message: text(input.message),
    approvedBy: text(input.approvedBy),
    // A ready-made recording of these exact words, played on Accept instead of the device voice.
    // Only the demo voice folder is accepted, the same rule the relay applies.
    audio: /^\/alerts\/demo\/voice\/[a-f0-9]{8}\.mp3$/.test(text(input.audio)) ? text(input.audio) : undefined,
    sentAt: new Date().toISOString(),
    synthetic: true
  };

  // The live room goes first: looking for a relay can take a few seconds where there is none.
  // input.live === false skips it, for a caller that has already sent to the room.
  const livePromise = input.live === false ? Promise.resolve(null) : sendLiveAlert(alert);

  let via = "broadcast";
  let listeners = null;
  const base = await findRelay(input.relayUrl, true);
  if (base) {
    let res = null;
    try {
      res = await fetch(base + "/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(alert)
      });
    } catch (err) { /* relay went away: tabs still get the broadcast below */ }
    if (res) {
      const body = await res.json().catch(function () { return {}; });
      if (!res.ok) { throw new Error(body.error || "The relay refused the alert."); }
      via = "relay";
      listeners = typeof body.listeners === "number" ? body.listeners : null;
    }
  }

  const channel = openChannel();
  if (channel) {
    channel.postMessage({ type: "alert", alert: alert });   // same id, so phones never ring twice
    setTimeout(function () { channel.close(); }, 300);
  }
  const live = await livePromise;
  return { alert: alert, via: via, listeners: listeners, live: live };
}

/* ------------------------------------------------------------------ sound */

let audioCtx = null;

/**
 * Browsers only play sound after a tap. Call this inside the opt-in tap (or any
 * click handler) so a later call can ring out loud.
 */
export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { return false; }
    if (!audioCtx) { audioCtx = new Ctx(); }
    if (audioCtx.state === "suspended") { audioCtx.resume(); }
    const blip = audioCtx.createBufferSource();
    blip.buffer = audioCtx.createBuffer(1, 1, 22050);
    blip.connect(audioCtx.destination);
    blip.start(0);
    if (window.speechSynthesis) { window.speechSynthesis.getVoices(); }   // voices load late: ask early
    return true;
  } catch (err) {
    return false;
  }
}

/** Australian ring cadence made with Web Audio: 400 + 450 Hz, ring ring, pause. */
function startRingtone() {
  let timer = null;
  let stopped = false;
  const live = [];
  const burst = function (at, length) {
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.22, at + 0.02);
    gain.gain.setValueAtTime(0.22, at + length - 0.03);
    gain.gain.linearRampToValueAtTime(0, at + length);
    gain.connect(audioCtx.destination);
    [400, 450].forEach(function (hz) {
      const osc = audioCtx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = hz;
      osc.connect(gain);
      osc.start(at);
      osc.stop(at + length + 0.02);
      live.push(osc);
    });
  };
  const ring = function () {
    if (stopped || !audioCtx) { return; }
    if (audioCtx.state === "suspended") { audioCtx.resume(); }
    const t = audioCtx.currentTime + 0.05;
    burst(t, 0.4);
    burst(t + 0.6, 0.4);
  };
  try {
    unlockAudio();
    if (audioCtx) { ring(); timer = setInterval(ring, 3000); }
  } catch (err) { /* no sound: the screen and vibration still show the call */ }
  return function stop() {
    stopped = true;
    clearInterval(timer);
    live.forEach(function (osc) { try { osc.stop(); } catch (err) { /* already stopped */ } });
  };
}

function startVibration() {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") { return function () {}; }
  const buzz = function () { try { navigator.vibrate([400, 200, 400]); } catch (err) { /* not allowed */ } };
  buzz();
  const timer = setInterval(buzz, 3000);
  return function stop() { clearInterval(timer); try { navigator.vibrate(0); } catch (err) { /* fine */ } };
}

/* ------------------------------------------------------------------ speech */

/**
 * Choose the most natural English voice the device has.
 * Best: a "Premium", "Enhanced", "Natural" or "Neural" voice (on a Mac these are free downloads in
 * System Settings > Accessibility > Spoken Content > System Voice > Manage Voices).
 * Next: Chrome's online "Google" voices, which are smoother than the small built-in ones but need internet.
 * Last: the small built-in voice. Australian is preferred, then British, then any English.
 * To force one voice for a demo, add ?voice=Name to the address (part of the name is enough).
 */
function pickVoice() {
  const voices = (window.speechSynthesis.getVoices() || []).filter(function (v) { return /^en/i.test(v.lang); });
  let wanted = "";
  try { wanted = (new URLSearchParams(location.search).get("voice") || "").toLowerCase(); } catch (err) { /* fine */ }
  if (wanted) {
    const named = voices.filter(function (v) { return v.name.toLowerCase().indexOf(wanted) >= 0; })[0];
    if (named) { return named; }
  }
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  const novelty = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Junior|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Ralph|Kathy|Grandma|Grandpa|Rocko|Eddy|Flo|Reed|Sandy|Shelley)\b/i;
  const score = function (v) {
    if (novelty.test(v.name)) { return -1; }
    let s = 0;
    if (/premium/i.test(v.name)) { s += 20; } else if (/natural|neural/i.test(v.name)) { s += 18; } else if (/enhanced|siri/i.test(v.name)) { s += 16; }
    else if (/^Google/i.test(v.name)) { s += online ? 8 : -5; }      // online voices: only when connected
    if (/^en[-_]AU/i.test(v.lang)) { s += 4; } else if (/^en[-_]GB/i.test(v.lang)) { s += 3; } else { s += 1; }
    if (/female|Karen|Matilda|Catherine|Samantha|Serena|Kate|Moira|Tessa/i.test(v.name)) { s += 1; }   // a steady, warm default
    if (v.localService) { s += 1; }
    return s;
  };
  return voices.slice().sort(function (a, b) { return score(b) - score(a); }).filter(function (v) { return score(v) > 0; })[0] || null;
}

/**
 * Play the message. If the alert carries a ready-made recording (alert.audio), play that:
 * it sounds the same on every device and needs no speech engine. Otherwise, or if the
 * recording cannot be played, read the words with the device's own voice.
 */
function playMessage(alert, onEnd) {
  if (!alert.audio || typeof Audio !== "function") { return speak(alert.message, onEnd); }
  let stopped = false, stopFallback = null;
  const el = new Audio(alert.audio);
  const fallback = function () { if (!stopped && !stopFallback) { stopFallback = speak(alert.message, onEnd); } };
  el.onended = function () { if (!stopped) { onEnd(true); } };
  el.onerror = fallback;
  const started = el.play();
  if (started && typeof started.catch === "function") { started.catch(fallback); }
  return function stop() { stopped = true; try { el.pause(); } catch (err) { /* fine */ } if (stopFallback) { stopFallback(); } };
}

/** Read the message aloud, sentence by sentence (long single utterances get cut off in Chrome). */
function speak(message, onEnd) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
  if (!synth || typeof SpeechSynthesisUtterance !== "function") { onEnd(false); return function () {}; }
  let cancelled = false;
  const parts = message.match(/[^.!?]+[.!?]*/g) || [message];
  const voice = pickVoice();
  try {
    synth.cancel();
    parts.forEach(function (part, i) {
      const u = new SpeechSynthesisUtterance(part.trim());
      u.lang = voice ? voice.lang : "en-AU";
      if (voice) { u.voice = voice; }
      u.rate = voice && /^Google/i.test(voice.name) ? 0.96 : 0.92;
      u.pitch = 1;
      if (i === parts.length - 1) {
        u.onend = function () { if (!cancelled) { onEnd(true); } };
        u.onerror = function () { if (!cancelled) { onEnd(false); } };
      }
      synth.speak(u);
    });
  } catch (err) {
    onEnd(false);
  }
  return function stop() { cancelled = true; try { synth.cancel(); } catch (err) { /* fine */ } };
}

/* ------------------------------------------------------------------ incoming call UI */

const STYLE_ID = "pt-call-style";
const CSS = `
.pt-call{position:absolute;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;box-sizing:border-box;
  padding:max(22px,env(safe-area-inset-top)) 22px max(26px,env(safe-area-inset-bottom));overflow:auto;text-align:center;
  color:#fff;background:linear-gradient(180deg,#1F6F6B 0%,#185956 45%,#134a48 100%);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:18px;line-height:1.4;
  -webkit-font-smoothing:antialiased;animation:pt-call-in .28s ease-out}
.pt-call *{box-sizing:border-box}
.pt-call.pt-fixed{position:fixed}
.pt-call button{font:inherit;color:inherit;cursor:pointer;border:0;-webkit-tap-highlight-color:transparent}
.pt-call button:focus-visible{outline:3px solid #E3A73B;outline-offset:3px}
.pt-call h2,.pt-call h3{font-family:ui-rounded,"SF Pro Rounded",system-ui,sans-serif}
.pt-demo{font-size:12px;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px;
  border:1px solid rgba(255,255,255,.45);color:rgba(255,255,255,.88)}
.pt-kicker{margin:26px 0 0;font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:#F3CD84}
.pt-caller{margin:8px 0 0;font-size:34px;line-height:1.1;font-weight:700}
.pt-sub{margin:10px 0 0;font-size:17px;color:rgba(255,255,255,.85)}
.pt-avatar{position:relative;width:132px;height:132px;margin:34px 0 0;border-radius:50%;display:grid;place-items:center;
  background:#fff;color:#1F6F6B}
.pt-avatar svg{width:64px;height:64px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.pt-avatar::before,.pt-avatar::after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid rgba(255,255,255,.8);
  animation:pt-call-pulse 2s ease-out infinite}
.pt-avatar::after{animation-delay:1s}
.pt-spacer{flex:1 1 auto;min-height:18px}
.pt-actions{display:flex;justify-content:space-around;width:100%;max-width:360px}
.pt-action{display:flex;flex-direction:column;align-items:center;gap:10px;background:none;font-size:16px}
.pt-round{width:78px;height:78px;border-radius:50%;display:grid;place-items:center;box-shadow:0 0 0 3px rgba(255,255,255,.9)}
.pt-round svg{width:34px;height:34px;fill:#fff}
.pt-decline .pt-round{background:#C8643B}
.pt-decline .pt-round svg{transform:rotate(135deg)}
.pt-accept .pt-round{background:#4E8F6A;animation:pt-call-nudge 1.2s ease-in-out infinite}
.pt-live{display:flex;align-items:center;gap:10px;margin:18px 0 0;font-size:15px;color:#F3CD84;font-variant-numeric:tabular-nums}
.pt-bars{display:inline-flex;align-items:flex-end;gap:3px;height:18px}
.pt-bars i{width:4px;height:6px;border-radius:2px;background:#F3CD84}
.pt-speaking .pt-bars i{animation:pt-call-bar .9s ease-in-out infinite}
.pt-speaking .pt-bars i:nth-child(2){animation-delay:.15s}
.pt-speaking .pt-bars i:nth-child(3){animation-delay:.3s}
.pt-speaking .pt-bars i:nth-child(4){animation-delay:.45s}
.pt-message{margin:18px 0 0;width:100%;max-width:520px;text-align:left;font-size:21px;line-height:1.45}
.pt-card{margin:20px 0 0;width:100%;max-width:520px;text-align:left;padding:18px;border-radius:16px;background:#fff;
  border:1px solid #EADFCF;color:#1F2A2E}
.pt-card h3{margin:0;font-size:22px;line-height:1.2;color:#1F6F6B}
.pt-card p{margin:8px 0 0;font-size:17px}
.pt-card .pt-by{font-size:14px;color:#5B6B70}
.pt-row{display:flex;gap:12px;width:100%;max-width:520px;margin:20px 0 0}
.pt-btn{flex:1;min-height:54px;border-radius:14px;font-size:17px;font-weight:600}
.pt-again{background:rgba(255,255,255,.16);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.45)}
.pt-end{background:#C8643B;color:#fff}
@keyframes pt-call-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pt-call-pulse{from{transform:scale(1);opacity:.9}to{transform:scale(1.7);opacity:0}}
@keyframes pt-call-nudge{0%,100%{transform:none}50%{transform:translateY(-6px)}}
@keyframes pt-call-bar{0%,100%{height:5px}50%{height:18px}}
@media (prefers-reduced-motion:reduce){.pt-call,.pt-call *{animation:none!important}}
`;

const ICON_CLINIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9H4z"/><path d="M12 10v6M9 13h6"/></svg>';
const ICON_PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.6 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.4 11.4 0 0 0 .6 3.6 1 1 0 0 1-.25 1z"/></svg>';

function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) { return; }
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) { node.className = className; }
  if (text != null) { node.textContent = text; }
  return node;
}

function clock(iso) {
  try { return new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }); }
  catch (err) { return ""; }
}

/**
 * Show a full-screen incoming call inside `container` (use document.body for the
 * whole page, or any positioned element such as a phone frame).
 * Accept reads the message aloud and shows it as text with a "Come to the clinic"
 * card. Decline stops the ringing and still shows the text, so the message is not lost.
 * @param {HTMLElement} container
 * @param {FamilyAlert} alert
 * @param {{onAccept?: Function, onDecline?: Function, onClose?: Function, ring?: boolean, speak?: boolean}} [options]
 * @returns {{el: HTMLElement, accept: Function, decline: Function, close: Function}}
 */
export function mountIncomingCall(container, alert, options) {
  const opts = options || {};
  const doc = container.ownerDocument || document;
  ensureStyle(doc);
  if (container.__ptCall) { container.__ptCall.close(); }       // one call at a time

  const place = alert.communityName || alert.communityId;
  const root = el(doc, "div", "pt-call" + (container === doc.body ? " pt-fixed" : ""));
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Incoming call from " + alert.clinicName);

  let stopRing = function () {};
  let stopBuzz = function () {};
  let stopSpeech = function () {};
  let tick = null;
  let closed = false;

  const silence = function () { stopRing(); stopBuzz(); stopSpeech(); clearInterval(tick); };
  const close = function () {
    if (closed) { return; }
    closed = true;
    silence();
    root.remove();
    if (container.__ptCall === api) { container.__ptCall = null; }
    if (opts.onClose) { opts.onClose(alert); }
  };

  const showRinging = function () {
    root.append(
      el(doc, "span", "pt-demo", "Synthetic data · demo call"),
      el(doc, "p", "pt-kicker", "Incoming call")
    );
    root.append(el(doc, "h2", "pt-caller", alert.clinicName));
    root.append(el(doc, "p", "pt-sub", "Community alert for " + place));
    const avatar = el(doc, "div", "pt-avatar");
    avatar.innerHTML = ICON_CLINIC;
    root.append(avatar, el(doc, "div", "pt-spacer"));

    const actions = el(doc, "div", "pt-actions");
    const button = function (kind, label, handler) {
      const b = el(doc, "button", "pt-action pt-" + kind);
      b.type = "button";
      const round = el(doc, "span", "pt-round");
      round.innerHTML = ICON_PHONE;
      b.append(round, el(doc, "span", "", label));
      b.addEventListener("click", handler);
      return b;
    };
    const acceptBtn = button("accept", "Accept", function () { answer(true); });
    actions.append(button("decline", "Decline", function () { answer(false); }), acceptBtn);
    root.append(actions);
    setTimeout(function () { try { acceptBtn.focus({ preventScroll: true }); } catch (err) { /* fine */ } }, 50);
  };

  const showMessage = function (accepted) {
    root.textContent = "";
    root.append(el(doc, "span", "pt-demo", "Synthetic data · demo call"));
    root.append(el(doc, "h2", "pt-caller", alert.clinicName));

    const live = el(doc, "p", "pt-live");
    const bars = el(doc, "span", "pt-bars");
    bars.innerHTML = "<i></i><i></i><i></i><i></i>";
    const liveText = el(doc, "span", "", accepted ? "On call · 0:00" : "Call declined. Here is the message.");
    if (accepted) { live.append(bars); }
    live.append(liveText);
    root.append(live);

    const message = el(doc, "p", "pt-message", alert.message);
    root.append(message);

    const card = el(doc, "section", "pt-card");
    card.append(
      el(doc, "h3", "", "Come to the clinic"),
      el(doc, "p", "", "Bring your child to " + alert.clinicName + " today if they have a skin sore or a sore throat."),
      el(doc, "p", "pt-by", "Sent " + clock(alert.sentAt) + " for " + place + ". Approved by " + alert.approvedBy + ", " + alert.clinicName + ".")
    );
    root.append(card);

    const row = el(doc, "div", "pt-row");
    const again = el(doc, "button", "pt-btn pt-again", accepted ? "Hear it again" : "Read it to me");
    again.type = "button";
    const end = el(doc, "button", "pt-btn pt-end", accepted ? "End call" : "Close");
    end.type = "button";
    row.append(again, end);
    root.append(row);

    const startedAt = Date.now();
    const read = function () {
      if (opts.speak === false) { return; }
      stopSpeech();
      live.classList.add("pt-speaking");
      stopSpeech = playMessage(alert, function () { live.classList.remove("pt-speaking"); });
    };
    again.addEventListener("click", read);
    end.addEventListener("click", close);
    if (accepted) {
      tick = setInterval(function () {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        liveText.textContent = "On call · " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      }, 1000);
      read();
    }
    setTimeout(function () { try { end.focus({ preventScroll: true }); } catch (err) { /* fine */ } }, 50);
  };

  const answer = function (accepted) {
    if (closed) { return; }
    stopRing(); stopBuzz();
    showMessage(accepted);
    if (accepted && opts.onAccept) { opts.onAccept(alert); }
    if (!accepted && opts.onDecline) { opts.onDecline(alert); }
  };

  const api = {
    el: root,
    accept: function () { answer(true); },
    decline: function () { answer(false); },
    close: close
  };

  showRinging();
  container.appendChild(root);
  container.__ptCall = api;
  if (opts.ring !== false) {
    stopRing = startRingtone();
    stopBuzz = startVibration();
  }
  return api;
}

/* ------------------------------------------------------------------ one-call setup */

/**
 * Subscribe and show the incoming call when an alert arrives: the three-line integration.
 * @param {{communityId: string, container?: HTMLElement, relayUrl?: string,
 *          onCall?: (alert: FamilyAlert) => void, onStatus?: Function}} options
 * @returns {() => void} stop listening
 */
export function listenForCalls(options) {
  return subscribe({
    communityId: options.communityId,
    relayUrl: options.relayUrl,
    onStatus: options.onStatus,
    onCall: function (alert) {
      mountIncomingCall(options.container || document.body, alert);
      if (options.onCall) { options.onCall(alert); }
    }
  });
}

/**
 * Client-side notifier adapters. The simulated call is the default and the only one
 * that is switched on. A real telephony adapter belongs on the server: see
 * alerts/server/notifiers.mjs for the documented, disabled stub.
 */
export const notifiers = {
  simulatedCall: {
    name: "simulated-call",
    enabled: true,
    notify: function (alert, container) { return mountIncomingCall(container || document.body, alert); }
  }
};
