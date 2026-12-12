/**
 * Notifier adapters: how an approved alert reaches families.
 *
 * Each adapter is { name, enabled, notify(alert, context) }.
 * `context.ring(alert)` pushes the alert to every opted-in phone that is connected
 * to the relay and returns how many phones it reached.
 */

/** Default: the simulated in-browser call. No accounts, no keys, no phone numbers. */
export const simulatedCall = {
  name: "simulated-call",
  enabled: true,
  async notify(alert, context) {
    return { reached: context.ring(alert) };
  }
};

/**
 * DISABLED STUB for a real voice or SMS provider. Nothing here places a call.
 *
 * To make it real, a clinic would need all of these first, outside this demo:
 *   - families' phone numbers held by the clinic, each with recorded consent to be
 *     called about community health alerts, and a way to withdraw;
 *   - a telephony provider account owned by the health service;
 *   - sign-off on the wording and on who may approve an alert.
 *
 * Configuration would come from the environment, never from the repo:
 *   ALERTS_TELEPHONY_PROVIDER   provider name
 *   ALERTS_TELEPHONY_API_KEY    provider credential
 *   ALERTS_TELEPHONY_FROM       the clinic's caller ID
 *
 * Then implement notify(): look up consented numbers for alert.communityId, ask the
 * provider to place a text-to-speech call (or send an SMS) with alert.message, and
 * return { reached }. Keep `enabled` false until all of the above exists.
 */
export const telephonyStub = {
  name: "telephony",
  enabled: false,
  async notify() {
    throw new Error("The telephony adapter is a disabled stub. This demo never calls real numbers.");
  }
};

/**
 * Demo voice call through Twilio: reads the approved message aloud to ONE number.
 *
 * Off unless all four environment variables are set when the relay starts. Nothing
 * is stored in the repo: no number, no key.
 *   TWILIO_ACCOUNT_SID   the account
 *   TWILIO_AUTH_TOKEN    its secret
 *   TWILIO_FROM          the Twilio number that makes the call, e.g. +1...
 *   ALERTS_CALL_TO       the one phone to ring, with country code, e.g. +61...
 *
 * This is for a demo on the presenter's own phone. It does not look up families:
 * the steps listed on the stub above (numbers held by the clinic, recorded consent,
 * a provider account owned by the health service) still come first for real use.
 */
const xml = (t) => String(t).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
export const voiceCall = {
  name: "voice-call",
  get enabled() {
    const e = process.env;
    return Boolean(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM && e.ALERTS_CALL_TO);
  },
  async notify(alert) {
    const e = process.env;
    const said = xml(alert.message);
    const twiml = '<Response><Pause length="1"/><Say language="en-AU">' + said + '</Say><Pause length="1"/>' +
      '<Say language="en-AU">I will say that once more. ' + said + ' Goodbye.</Say></Response>';
    const res = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + encodeURIComponent(e.TWILIO_ACCOUNT_SID) + "/Calls.json", {
      method: "POST",
      headers: {
        "Authorization": "Basic " + Buffer.from(e.TWILIO_ACCOUNT_SID + ":" + e.TWILIO_AUTH_TOKEN).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ To: e.ALERTS_CALL_TO, From: e.TWILIO_FROM, Twiml: twiml })
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error("the phone provider refused the call (" + res.status + (body.message ? ": " + body.message : "") + ")");
    }
    return { reached: 1 };
  }
};

export const defaultNotifiers = [simulatedCall, voiceCall, telephonyStub];
