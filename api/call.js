// Vercel serverless function: places a real phone call for a family alert through Twilio.
// Nothing here holds credentials or phone numbers. Configure them as Vercel environment variables:
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER (the Twilio number, E.164),
//   DEMO_CALL_TO (the one opted-in demo phone, E.164), CALL_PIN (typed on the trigger page).
// Without them the endpoint answers 501 and the platform keeps using the in-app simulated call.

const MAX_MESSAGE = 600;

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Use POST." });
    return;
  }

  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER, DEMO_CALL_TO, CALL_PIN } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER || !DEMO_CALL_TO || !CALL_PIN) {
    res.status(501).json({ ok: false, error: "Real calls are not configured on this deployment." });
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch {
    res.status(400).json({ ok: false, error: "Body must be JSON." });
    return;
  }

  const approvedBy = String(body.approvedBy || "").trim();
  const message = String(body.message || "").trim().slice(0, MAX_MESSAGE);
  if (String(body.pin || "") !== CALL_PIN) {
    res.status(403).json({ ok: false, error: "Wrong call PIN." });
    return;
  }
  if (!approvedBy) {
    res.status(400).json({ ok: false, error: "A named person must approve the alert." });
    return;
  }
  if (!message) {
    res.status(400).json({ ok: false, error: "The alert message is empty." });
    return;
  }

  const spoken = escapeXml(message);
  const twiml =
    '<Response><Pause length="1"/>' +
    `<Say voice="Polly.Olivia" language="en-AU">${spoken}</Say>` +
    '<Pause length="1"/>' +
    `<Say voice="Polly.Olivia" language="en-AU">Again: ${spoken}</Say>` +
    "</Response>";

  const form = new URLSearchParams({ To: DEMO_CALL_TO, From: TWILIO_FROM_NUMBER, Twiml: twiml });
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64");

  try {
    const reply = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Calls.json`,
      {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: form
      }
    );
    const data = await reply.json().catch(() => ({}));
    if (!reply.ok) {
      res.status(502).json({ ok: false, error: data.message || "The telephony provider refused the call." });
      return;
    }
    res.status(200).json({ ok: true, status: data.status || "queued" });
  } catch {
    res.status(502).json({ ok: false, error: "Could not reach the telephony provider." });
  }
};
