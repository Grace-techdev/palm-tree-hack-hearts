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

export const defaultNotifiers = [simulatedCall, telephonyStub];
