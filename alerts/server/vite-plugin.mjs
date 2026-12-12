/**
 * Vite plugin: host the alert endpoints on an app's own dev (and preview) server,
 * so the app needs no separate relay process.
 *
 *   // vite.config.js
 *   import { familyAlerts } from "../alerts/server/vite-plugin.mjs";
 *   export default { plugins: [familyAlerts()], server: { host: true } };
 *
 * `server.host: true` puts the dev server on the LAN so a phone can reach it.
 */
import { createAlertsHandler } from "./relay.mjs";

export function familyAlerts(options = {}) {
  const handler = createAlertsHandler({ log: (line) => console.log("[alerts] " + line), ...options });
  const use = (server) => {
    server.middlewares.use((req, res, next) => {
      Promise.resolve(handler(req, res, next)).catch(next);
    });
  };
  return {
    name: "palm-tree-family-alerts",
    configureServer: use,
    configurePreviewServer: use
  };
}

export default familyAlerts;
