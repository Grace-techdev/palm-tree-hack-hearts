#!/usr/bin/env node
/* Prints, as JSON, every call message the demo can send for the latest month, with the fingerprint
   the apps use to find its recording:
   - the clinic app's "Call families" wording (each clinic, 1-month and 3-month window)
   - the trigger page's suggested wording (each community in alerts/demo/hotspots.json)
   Run from the repository root:  node alerts/scripts/list_call_messages.js > /tmp/messages.json */
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const root = path.resolve(__dirname, "..", "..");
const CallMessage = require(path.join(root, "clinics", "call-message.js"));

async function main() {
  const seen = {}, out = [];
  const add = (clinic, text) => {
    const hash = CallMessage.hash(text);
    if (!seen[hash]) { seen[hash] = true; out.push({ hash, clinic, text }); }
  };

  const src = fs.readFileSync(path.join(root, "clinics", "data.js"), "utf8");
  const D = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
  const month = D.months.length - 1;
  for (const c of D.clinics) for (const win of ["1", "3"]) add(c.clinic, CallMessage.build(D, c.id, month, win).text);

  const { defaultMessage } = await import(pathToFileURL(path.join(root, "alerts", "client", "family-alerts.js")).href);
  const hotspots = JSON.parse(fs.readFileSync(path.join(root, "alerts", "demo", "hotspots.json"), "utf8"));
  for (const c of hotspots.communities) add(c.clinic, defaultMessage({ clinicName: c.clinic, communityName: c.name, poct: c.poct }));

  process.stdout.write(JSON.stringify(out, null, 1));
}

main();
