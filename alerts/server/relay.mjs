#!/usr/bin/env node
/**
 * Family alert relay: a tiny, no-dependency Node server so a trigger on one device
 * rings phones on other devices.
 *
 *   POST /alerts                         send an approved alert
 *   GET  /alerts/stream?community=<id>   Server-Sent Events, one "alert" event per call
 *   GET  /alerts/health                  who is listening, LAN addresses
 *   GET  /alerts/recent                  the last alerts sent (who approved, when)
 *
 * It also serves the repo's app folders as static files, so one process and one
 * address is enough for a demo:  http://<laptop>:5199/community/  and
 * http://<laptop>:5199/alerts/demo/trigger.html
 *
 * Run:  node alerts/server/relay.mjs  [--port 5199] [--host 127.0.0.1] [--serve alerts,community,clinics,live]
 * CORS is open: this is a local demo relay, not a production service.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultNotifiers } from "./notifiers.mjs";

const SERVICE = "palm-tree-family-alerts";
const MAX_BODY = 16 * 1024;
const MAX_MESSAGE = 600;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8"
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === "IPv4" && !item.internal) { out.push(item.address); }
    }
  }
  return out;
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function json(res, status, body) {
  cors(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error("too large")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function clean(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * The alert endpoints as a connect-style handler: (req, res, next).
 * Works with node:http directly and as Vite / Express middleware.
 * @param {{notifiers?: Array, port?: number, log?: (line: string) => void}} [options]
 */
export function createAlertsHandler(options = {}) {
  const notifiers = options.notifiers || defaultNotifiers;
  const log = options.log || (() => {});
  const clients = new Set();        // { res, community }
  const recent = [];

  const listeners = () => {
    const by = {};
    for (const c of clients) { by[c.community] = (by[c.community] || 0) + 1; }
    return by;
  };

  const ring = (alert) => {
    let reached = 0;
    const frame = "event: alert\ndata: " + JSON.stringify(alert) + "\n\n";
    for (const c of clients) {
      if (c.community === alert.communityId || c.community === "*") {
        c.res.write(frame);
        if (c.community !== "*") { reached += 1; }
      }
    }
    return reached;
  };

  const heartbeat = setInterval(() => {
    for (const c of clients) { c.res.write(": keep-alive\n\n"); }
  }, 15000);
  heartbeat.unref();

  return async function alertsHandler(req, res, next) {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/alerts" && !url.pathname.startsWith("/alerts/")) {
      return next ? next() : false;
    }
    const route = url.pathname.replace(/\/$/, "");
    if (!["/alerts", "/alerts/stream", "/alerts/health", "/alerts/recent"].includes(route)) {
      return next ? next() : false;                    // e.g. static files under /alerts/client/
    }

    if (req.method === "OPTIONS") { cors(res); res.writeHead(204); res.end(); return true; }

    if (route === "/alerts/health" && req.method === "GET") {
      const by = listeners();
      const port = options.port || (req.socket && req.socket.localPort);
      json(res, 200, {
        ok: true, service: SERVICE, listeners: by,
        notifiers: notifiers.filter((n) => n.enabled).map((n) => n.name),
        total: Object.entries(by).reduce((n, [k, v]) => n + (k === "*" ? 0 : v), 0),
        lanUrls: lanAddresses().map((ip) => "http://" + ip + ":" + port)
      });
      return true;
    }

    if (route === "/alerts/recent" && req.method === "GET") {
      json(res, 200, { ok: true, alerts: recent });
      return true;
    }

    if (route === "/alerts/stream" && req.method === "GET") {
      const community = clean(url.searchParams.get("community"), 40);
      if (!community) { json(res, 400, { ok: false, error: "Add ?community=<id>." }); return true; }
      cors(res);
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
      });
      res.write("retry: 2000\nevent: hello\ndata: {\"ok\":true}\n\n");
      const client = { res, community };
      clients.add(client);
      log("phone listening for " + community + " (" + clients.size + " connected)");
      req.on("close", () => { clients.delete(client); log("phone left " + community + " (" + clients.size + " connected)"); });
      return true;
    }

    if (route === "/alerts" && req.method === "POST") {
      let input;
      try { input = JSON.parse(await readBody(req)); }
      catch (err) { json(res, 400, { ok: false, error: "Send the alert as JSON." }); return true; }
      const alert = {
        id: clean(input.id, 40) || "A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        communityId: clean(input.communityId, 40),
        communityName: clean(input.communityName, 80) || undefined,
        clinicName: clean(input.clinicName, 80),
        level: clean(input.level, 20) || "more",
        message: clean(input.message, MAX_MESSAGE + 1),
        approvedBy: clean(input.approvedBy, 80),
        // optional ready-made recording of the message; only files in our own voice folder are accepted
        audio: /^\/alerts\/demo\/voice\/[a-f0-9]{8}\.mp3$/.test(clean(input.audio, 80)) ? clean(input.audio, 80) : undefined,
        sentAt: new Date().toISOString(),
        synthetic: true
      };
      const problem =
        !alert.approvedBy ? "A named clinic person must approve before an alert is sent." :
        !alert.communityId ? "Choose a community." :
        !alert.clinicName ? "The clinic name is missing." :
        !alert.message ? "The message is empty." :
        alert.message.length > MAX_MESSAGE ? "Keep the message under " + MAX_MESSAGE + " characters." : null;
      if (problem) { json(res, 400, { ok: false, error: problem }); return true; }

      let reached = 0;
      const used = [];
      const failed = [];
      for (const notifier of notifiers) {
        if (!notifier.enabled) { continue; }
        try {
          const result = await notifier.notify(alert, { ring });
          reached += (result && result.reached) || 0;
          used.push(notifier.name);
        } catch (err) {
          log("notifier " + notifier.name + " failed: " + err.message);
          failed.push({ name: notifier.name, error: err.message });
        }
      }
      recent.unshift({ ...alert, reached, notifiers: used });
      recent.length = Math.min(recent.length, 20);
      log("alert for " + (alert.communityName || alert.communityId) + ", approved by " + alert.approvedBy + ": rang " + reached + " phone(s)");
      json(res, 200, { ok: true, id: alert.id, listeners: reached, notifiers: used, failed });
      return true;
    }

    json(res, 405, { ok: false, error: "Method not allowed." });
    return true;
  };
}

/** Read-only static files from an allow-list of top-level folders in the repo. */
function createStaticHandler(root, folders) {
  return function staticHandler(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") { json(res, 405, { ok: false, error: "Method not allowed." }); return; }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
    catch (err) { json(res, 400, { ok: false, error: "Bad path." }); return; }
    if (pathname === "/") {
      res.writeHead(302, { Location: "/alerts/demo/trigger.html" });
      res.end();
      return;
    }
    const parts = pathname.split("/").filter(Boolean);
    const hidden = parts.some((p) => p.startsWith(".") || p === "node_modules");
    const file = path.resolve(root, "." + pathname);
    if (hidden || !folders.includes(parts[0]) || !file.startsWith(root + path.sep)) {
      json(res, 404, { ok: false, error: "Not found." });
      return;
    }
    fs.stat(file, (err, stat) => {
      if (!err && stat.isDirectory()) {
        if (!pathname.endsWith("/")) { res.writeHead(302, { Location: pathname + "/" }); res.end(); return; }
        return send(path.join(file, "index.html"));
      }
      return send(file);
    });
    function send(target) {
      fs.readFile(target, (err, data) => {
        if (err) { json(res, 404, { ok: false, error: "Not found." }); return; }
        cors(res);
        res.writeHead(200, {
          "Content-Type": MIME[path.extname(target).toLowerCase()] || "application/octet-stream",
          "Cache-Control": "no-store"
        });
        res.end(req.method === "HEAD" ? undefined : data);
      });
    }
  };
}

/**
 * Start the relay.
 * @param {{port?: number, host?: string, serve?: string[], root?: string, notifiers?: Array, quiet?: boolean}} [options]
 * @returns {Promise<http.Server>}
 */
export function startRelay(options = {}) {
  const port = Number(options.port || process.env.ALERTS_PORT || 5199);
  const host = options.host || "0.0.0.0";              // also on the LAN, so a phone on the same wifi can connect
  const log = options.quiet ? () => {} : (line) => console.log("[alerts] " + line);
  const alerts = createAlertsHandler({ notifiers: options.notifiers, port, log });
  const statics = createStaticHandler(options.root || REPO_ROOT, options.serve || ["alerts", "community", "clinics", "live"]);
  const server = http.createServer(async (req, res) => {
    try {
      const handled = await alerts(req, res);
      if (handled === false) { statics(req, res); }
    } catch (err) {
      if (!res.headersSent) { json(res, 500, { ok: false, error: "Relay error." }); }
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      log("family alert relay on http://localhost:" + port);
      log("  clinic app:   http://localhost:" + port + "/clinics/");
      log("  real phone call: " + ((options.notifiers || defaultNotifiers).some((n) => n.name === "voice-call" && n.enabled) ? "ON (rings the number in ALERTS_CALL_TO)" : "off (set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM and ALERTS_CALL_TO to turn it on)"));
      for (const ip of lanAddresses()) {
        log("  on the wifi:  http://" + ip + ":" + port + "/community/   (parents app, for a phone)");
        log("                http://" + ip + ":" + port + "/alerts/demo/trigger.html   (clinic trigger)");
      }
      resolve(server);
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (name) => {
    const i = process.argv.indexOf("--" + name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  startRelay({
    port: arg("port"),
    host: arg("host"),                                   // e.g. --host 127.0.0.1 to keep it on this computer only
    serve: arg("serve") ? arg("serve").split(",").map((s) => s.trim()).filter(Boolean) : undefined
  }).catch((err) => {
    console.error("[alerts] could not start: " + err.message);
    process.exit(1);
  });
}
