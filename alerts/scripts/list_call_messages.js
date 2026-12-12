#!/usr/bin/env node
/* Prints, as JSON, every call message the clinic app can produce for the latest month
   (each clinic, 1-month and 3-month window), with the fingerprint the app uses to find its recording.
   Run from the repository root:  node alerts/scripts/list_call_messages.js > /tmp/messages.json */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..", "..");
const CallMessage = require(path.join(root, "clinics", "call-message.js"));
const src = fs.readFileSync(path.join(root, "clinics", "data.js"), "utf8");
const D = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
const month = D.months.length - 1, seen = {}, out = [];
for (const c of D.clinics) for (const win of ["1", "3"]) {
  const text = CallMessage.build(D, c.id, month, win).text, hash = CallMessage.hash(text);
  if (!seen[hash]) { seen[hash] = true; out.push({ hash, clinic: c.clinic, text }); }
}
process.stdout.write(JSON.stringify(out, null, 1));
