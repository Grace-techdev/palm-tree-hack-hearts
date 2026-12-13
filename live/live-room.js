/**
 * Live room: phones that scanned a QR code join a room, and whatever the stage sends reaches
 * every phone in the room within about a second, on any network (4G or wifi), with no server of ours.
 *
 * - Supabase Realtime Broadcast carries the events; Presence counts who is in the room.
 * - A BroadcastChannel also carries them between tabs of one browser, so a demo on one laptop
 *   still works with no internet.
 * - Every event has an id, so a page that gets the same event both ways handles it once.
 *
 * Framework-free ES module. Add ?debug to any page that uses it to see a live debug panel.
 *
 *   import { joinRoom, roomFromUrl } from "../live/live-room.js";
 *   const room = joinRoom(roomFromUrl(), { role: "phone", onEvent: (evt, info) => { ... } });
 *   await room.send("ping", { n: 1 });   // from the stage
 */
import { LIVE_CONFIG } from "./live-config.js";

const EVENT = "live";                 // the one Broadcast event name; the kind of event is evt.type
const TAB_PREFIX = "live-room:";      // BroadcastChannel name prefix
const ROOM_RULE = /^[A-Za-z0-9_-]{3,40}$/;

/* ------------------------------------------------------------------ helpers */

function newId(prefix) {
  // crypto.randomUUID is missing on plain http LAN addresses, so do not rely on it.
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function withTimeout(promise, ms, what) {
  return Promise.race([promise, new Promise(function (_, reject) {
    setTimeout(function () { reject(new Error(what + " took longer than " + ms + " ms")); }, ms);
  })]);
}

let clientPromise = null;
function supabaseClient() {
  if (!LIVE_CONFIG.supabaseUrl || !LIVE_CONFIG.supabaseKey) { return Promise.resolve(null); }
  if (!clientPromise) {
    clientPromise = withTimeout(import(LIVE_CONFIG.supabaseJs), 8000, "Loading supabase-js")
      .then(function (m) { return m.createClient(LIVE_CONFIG.supabaseUrl, LIVE_CONFIG.supabaseKey, { auth: { persistSession: false } }); })
      .catch(function (err) { clientPromise = null; debugLog("error", "Live room unavailable: " + err.message); return null; });
  }
  return clientPromise;
}

/** The room named in the address (?room=...), or the default room from live-config.js. */
export function roomFromUrl() {
  try {
    const r = new URLSearchParams(location.search).get("room");
    if (r && ROOM_RULE.test(r)) { return r; }
  } catch (err) { /* no location: fall through */ }
  return LIVE_CONFIG.defaultRoom;
}

/** A fresh, hard-to-guess room name, for a test of your own. */
export function newRoomName() {
  return "room-" + Math.random().toString(36).slice(2, 8);
}

/**
 * Full address for a QR code: path (relative to this page) with ?room= and an optional #hash.
 * On a protected Vercel preview, open the stage page with ?share=<token> (the token from a Vercel
 * shareable link): QR links then carry it as _vercel_share, so phones get in without a Vercel login.
 * Vercel removes _vercel_share from the address after the first visit, which is why it is read from ?share=.
 */
export function roomLink(path, room, hash) {
  const u = new URL(path, location.href);
  u.searchParams.set("room", room);
  let share = null;
  try { share = new URLSearchParams(location.search).get("share"); } catch (err) { /* fine */ }
  if (share && /^[A-Za-z0-9]{8,64}$/.test(share)) {
    u.searchParams.set("share", share);
    u.searchParams.set("_vercel_share", share);
  }
  if (hash) { u.hash = hash; }
  return u.toString();
}

/* ------------------------------------------------------------------ rooms */

// One connection per room per page, shared by every joinRoom() call for that room.
// The first call decides the page's role in the room ("stage" or "phone").
const rooms = new Map();

function openRoom(name, role) {
  const r = {
    name: name, role: role, me: newId(role === "stage" ? "S" : "P"),
    status: "connecting", people: { phones: 0, stages: 0 },
    seen: new Set(), listeners: new Set(), channel: null, tabs: null, closed: false
  };
  let markReady;
  r.ready = new Promise(function (resolve) { markReady = resolve; });

  const setStatus = function (s) {
    if (r.status === s) { return; }
    r.status = s;
    if (s !== "connecting") { markReady(s); }
    debugState(r);
    r.listeners.forEach(function (l) { if (l.onStatus) { l.onStatus(s); } });
  };
  r.deliver = function (evt, via) {
    if (r.closed || !evt || !evt.id || r.seen.has(evt.id)) { return; }
    r.seen.add(evt.id);
    const info = { via: via, ms: typeof evt.sentAt === "number" ? Date.now() - evt.sentAt : null };
    debugEvent("in", evt, info);
    r.listeners.forEach(function (l) { if (l.onEvent) { l.onEvent(evt, info); } });
  };

  // Tabs of the same browser: works with no internet at all. ?notabs turns it off, so a test on one
  // laptop has to go through Supabase, like a phone would.
  const noTabs = typeof location !== "undefined" && /[?&]notabs\b/.test(location.search);
  try { r.tabs = !noTabs && typeof BroadcastChannel === "function" ? new BroadcastChannel(TAB_PREFIX + name) : null; } catch (err) { r.tabs = null; }
  if (r.tabs) { r.tabs.onmessage = function (e) { r.deliver(e.data, "tab"); }; }

  supabaseClient().then(function (client) {
    if (r.closed) { return; }
    if (!client) { setStatus("offline"); return; }
    r.client = client;
    const ch = client.channel("live:" + name, {
      config: { broadcast: { self: false, ack: true }, presence: { key: r.me } }
    });
    r.channel = ch;
    ch.on("broadcast", { event: EVENT }, function (msg) { r.deliver(msg && msg.payload, "live"); });
    ch.on("presence", { event: "sync" }, function () {
      const state = ch.presenceState();
      let phones = 0, stages = 0;
      Object.keys(state).forEach(function (key) {
        const first = state[key] && state[key][0];
        if (first && first.role === "stage") { stages += 1; } else { phones += 1; }
      });
      r.people = { phones: phones, stages: stages };
      debugState(r);
      r.listeners.forEach(function (l) { if (l.onPresence) { l.onPresence(r.people); } });
    });
    ch.subscribe(function (s, err) {
      if (s === "SUBSCRIBED") {
        setStatus("live");
        ch.track({ role: r.role, since: Date.now() });
      } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
        if (err) { debugLog("error", "Live room: " + (err.message || s)); }
        setStatus("reconnecting");        // supabase-js keeps retrying on its own
      } else if (s === "CLOSED" && !r.closed) {
        setStatus("offline");
      }
    });
  });

  // A phone that comes back from the background may have missed the reconnect: nudge it.
  if (typeof document !== "undefined") {
    r.onVisible = function () {
      if (document.visibilityState === "visible" && r.client && r.client.realtime && !r.client.realtime.isConnected()) {
        r.client.realtime.connect();
      }
    };
    document.addEventListener("visibilitychange", r.onVisible);
  }

  r.send = async function (type, data) {
    const evt = { id: newId("E"), type: type, data: data === undefined ? null : data, from: r.me, sentAt: Date.now() };
    r.seen.add(evt.id);
    if (r.tabs) { r.tabs.postMessage(evt); }
    // Wait briefly for the room on the first send, so an early press is not lost.
    if (r.status === "connecting") { await withTimeout(r.ready, 5000, "Joining the room").catch(function () {}); }
    let live = "not connected";
    if (r.channel) {
      try { live = await withTimeout(r.channel.send({ type: "broadcast", event: EVENT, payload: evt }), 5000, "Sending"); }
      catch (err) { live = err.message; }
    }
    const result = { id: evt.id, live: live, ok: live === "ok", ms: Date.now() - evt.sentAt, phones: r.people.phones };
    debugEvent("out", evt, { via: result.ok ? "live" : "tab", ms: result.ms, note: result.ok ? "" : live });
    return result;
  };

  r.close = function () {
    r.closed = true;
    if (r.tabs) { r.tabs.close(); }
    if (r.onVisible) { document.removeEventListener("visibilitychange", r.onVisible); }
    if (r.client && r.channel) { r.client.removeChannel(r.channel); }
    rooms.delete(name);
  };

  debugState(r);
  return r;
}

/**
 * Join a room. Returns a handle; call leave() when done.
 * @param {string} name room name (see roomFromUrl)
 * @param {{role?: "stage"|"phone",
 *          onEvent?: (evt: {id: string, type: string, data: any, from: string, sentAt: number},
 *                     info: {via: "live"|"tab", ms: number|null}) => void,
 *          onPresence?: (people: {phones: number, stages: number}) => void,
 *          onStatus?: (status: "connecting"|"live"|"reconnecting"|"offline") => void}} [options]
 *   info.ms is the delay from send to receive. Across two devices it includes the gap between their clocks.
 */
export function joinRoom(name, options) {
  const opts = options || {};
  const room = ROOM_RULE.test(name || "") ? name : LIVE_CONFIG.defaultRoom;
  const r = rooms.get(room) || openRoom(room, opts.role === "stage" ? "stage" : "phone");
  rooms.set(room, r);
  const listener = { onEvent: opts.onEvent, onPresence: opts.onPresence, onStatus: opts.onStatus };
  r.listeners.add(listener);
  if (listener.onStatus) { listener.onStatus(r.status); }
  if (listener.onPresence && r.status === "live") { listener.onPresence(r.people); }
  return {
    room: room,
    id: r.me,
    role: r.role,
    send: r.send,
    status: function () { return r.status; },
    people: function () { return r.people; },
    leave: function () {
      r.listeners.delete(listener);
      if (r.listeners.size === 0) { r.close(); }
    }
  };
}

/* ------------------------------------------------------------------ debug panel (?debug) */

const DEBUG = typeof location !== "undefined" && /[?&]debug\b/.test(location.search);
let panel = null;
const lines = [];

function debugPanel() {
  if (!DEBUG || typeof document === "undefined" || !document.body) { return null; }
  if (panel) { return panel; }
  panel = document.createElement("div");
  panel.setAttribute("aria-live", "off");
  panel.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483647;width:min(360px,calc(100vw - 16px));max-height:45vh;overflow:auto;" +
    "background:rgba(20,28,31,.92);color:#E8F0EE;font:12px/1.45 ui-monospace,Menlo,monospace;border-radius:10px;padding:8px 10px;box-shadow:0 6px 24px rgba(0,0,0,.3)";
  panel.innerHTML = '<div data-head style="font-weight:700;margin-bottom:4px"></div><div data-lines></div>';
  panel.addEventListener("click", function () { const l = panel.querySelector("[data-lines]"); l.hidden = !l.hidden; });
  document.body.appendChild(panel);
  return panel;
}

function debugState(r) {
  const p = debugPanel();
  if (!p) { return; }
  p.querySelector("[data-head]").textContent =
    "room " + r.name + " · " + r.role + " · " + r.status + " · phones " + r.people.phones + " · stages " + r.people.stages;
}

function debugLog(kind, text) {
  if (typeof console !== "undefined" && kind === "error") { console.warn(text); }
  const p = debugPanel();
  if (!p) { return; }
  const t = new Date().toLocaleTimeString("en-AU", { hour12: false });
  lines.unshift(t + "  " + text);
  lines.length = Math.min(lines.length, 12);
  p.querySelector("[data-lines]").textContent = "";
  lines.forEach(function (line) {
    const d = document.createElement("div");
    d.textContent = line;
    p.querySelector("[data-lines]").appendChild(d);
  });
}

function debugEvent(dir, evt, info) {
  debugLog(dir, (dir === "in" ? "← " : "→ ") + evt.type + " via " + info.via +
    (info.ms != null ? " " + info.ms + " ms" : "") + (info.note ? " (" + info.note + ")" : ""));
}
