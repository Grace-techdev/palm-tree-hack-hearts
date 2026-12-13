# Family alert call

A small, self-contained module for the Palm Tree platform. When something serious is happening in a community (for example Strep A is much more common than usual), a named clinic person approves an alert, and every parent phone that has the app open and has opted in for that community gets an incoming call with a short spoken message.

For the demo the call is simulated inside the browser: a full-screen incoming-call screen, a ringtone made with Web Audio, vibration where the phone supports it, and the message read aloud with the browser's own speech. No accounts, no keys, no real phone numbers. Everything is marked "Synthetic data · demo call".

## What is in here

- `client/family-alerts.js`: the framework-free ES module (`subscribe`, `mountIncomingCall`, `triggerAlert` and helpers).
- `client/autowire.js`: one-line wiring for an app that exposes the Palm Tree opt-in hook (the parents app does).
- `client/qr.js`: a small offline QR code maker (`qrSvg(text)`), used by the trigger page so a phone can scan the app's address.
- `client/react.js`: a tiny `useFamilyAlerts` hook for React apps. The module itself does not depend on React.
- `server/relay.mjs`: a no-dependency Node relay (`POST /alerts`, Server-Sent Events) so a trigger on one device rings phones on other devices. It also serves the app folders, so one process is enough for a demo.
- `server/vite-plugin.mjs`: the same endpoints as a Vite plugin, for an app that wants to host them on its own dev server.
- `server/notifiers.mjs`: the notifier adapters. The simulated call is the default; the telephony adapter is a documented, disabled stub.
- `demo/trigger.html`: the clinic-side page. Choose a community, check the words, type the approving person's name, press "Call families in <community>".
- `demo/phone.html`: a stand-in parent phone, to try the call without the parents app.
- `scripts/build_hotspots.py`: precomputes which communities are much more than usual this month (November 2025 is treated as the current month) into `demo/hotspots.json` and `demo/hotspots.js`.

## Run the relay

```bash
node alerts/server/relay.mjs
```

It listens on port 5199 on every network interface, so a phone on the same wifi can connect, and prints the addresses to use. Options: `--port 5200`, `--serve alerts,community,clinics,live` (which top-level folders it serves as static files).

- Clinic trigger: `http://localhost:5199/alerts/demo/trigger.html`
- Parents app: `http://localhost:5199/community/`
- Test phone: `http://localhost:5199/alerts/demo/phone.html`

With no relay running, the module falls back to a `BroadcastChannel`: a trigger in one browser tab rings other tabs of the same origin (for example with `python3 -m http.server 5192` at the repo root, `http://localhost:5192/alerts/demo/trigger.html` rings `http://localhost:5192/community/`).

## Integration in three lines

```js
import { listenForCalls, unlockAudio } from "../alerts/client/family-alerts.js";
optInSwitch.addEventListener("click", unlockAudio);                 // sound needs one tap first
const stop = listenForCalls({ communityId: "C050" });               // call stop() when the family opts out
```

For an app that exposes the Palm Tree hook (`window.PalmTreeCommunity` and the `palm-tree:alert-optin` event), it is one line after the app script:

```html
<script type="module" src="../alerts/client/autowire.js"></script>
```

If the app's web root is its own folder (the parents app is served from `community/`), the page cannot reach `../alerts`. Copy the two client files into the app and load the copy:

```bash
mkdir -p community/alerts-client && cp alerts/client/family-alerts.js alerts/client/autowire.js community/alerts-client/
```

```html
<script type="module" src="alerts-client/autowire.js"></script>
```

The copy still finds the relay by itself (the page's own origin first, then port 5199 on the same host). Copy again after any change in `alerts/client/`.

In React:

```jsx
import { useFamilyAlerts } from "../alerts/client/react.js";
const status = useFamilyAlerts({ communityId, enabled: optedIn });   // "off" | "relay" | "tab-only" | "reconnecting"
```

To send an alert from any clinic-side app:

```js
import { triggerAlert, defaultMessage } from "../alerts/client/family-alerts.js";
await triggerAlert({
  communityId: "C050", communityName: "Ghost Gum Lagoon", clinicName: "Ghost Gum Lagoon Health Centre",
  level: "much_more", approvedBy: "Maya Jones, clinic nurse",
  message: defaultMessage({ clinicName: "Ghost Gum Lagoon Health Centre", communityName: "Ghost Gum Lagoon" })
});
```

## API

Client (`client/family-alerts.js`):

| Export | What it does |
| --- | --- |
| `subscribe({ communityId, onCall, relayUrl?, onStatus? })` | Listens for alerts for one community over the relay and the BroadcastChannel. Returns `unsubscribe()`. Each alert is delivered once. |
| `mountIncomingCall(container, alert, options?)` | Shows the incoming call inside `container` (`document.body` for the whole page). Accept reads the message aloud and shows it with a "Come to the clinic" card; Decline stops the ringing and still shows the text. Returns `{ el, accept, decline, close }`. Options: `onAccept`, `onDecline`, `onClose`, `ring: false`, `speak: false`. |
| `listenForCalls({ communityId, container?, relayUrl?, onCall?, onStatus? })` | `subscribe` plus `mountIncomingCall` in one call. Returns `stop()`. |
| `triggerAlert({ communityId, communityName?, clinicName, level?, message, approvedBy, relayUrl? })` | Sends an alert. Throws if `approvedBy` is empty. Resolves to `{ alert, via: "relay" or "broadcast", listeners }`. |
| `defaultMessage({ clinicName, communityName, poct? })` | The suggested wording: plain, warm, no diagnosis. `poct: false` swaps the last sentence for communities whose swabs go to a lab. |
| `unlockAudio()` | Call inside a tap so a later call can ring out loud. |
| `relayStatus()` | `{ base, listeners, total, lanUrls }` or `null` when no relay is running. |
| `configure({ relayUrl })` | Point the module at a relay on another address. Otherwise it tries the page's own origin, then port 5199 on the page's host. |
| `notifiers` | Client adapters; `notifiers.simulatedCall` is the default. |

Relay (`server/relay.mjs`):

| Endpoint | What it does |
| --- | --- |
| `POST /alerts` | JSON body `{ communityId, communityName?, clinicName, level?, message, approvedBy }`. Refuses an alert with no `approvedBy`. Answers `{ ok, id, listeners }` where `listeners` is how many phones rang. |
| `GET /alerts/stream?community=<id>` | Server-Sent Events; one `alert` event per call for that community. |
| `GET /alerts/health` | `{ ok, service, listeners: { <id>: n }, total, lanUrls }`. |
| `GET /alerts/recent` | The last 20 alerts with who approved each one and how many phones rang (kept in memory only). |

Node exports: `startRelay(options)`, `createAlertsHandler(options)` (a connect-style `(req, res, next)` handler), and `familyAlerts()` from `server/vite-plugin.mjs`:

```js
// vite.config.js
import { familyAlerts } from "../alerts/server/vite-plugin.mjs";
export default { plugins: [familyAlerts()], server: { host: true } };
```

## Notifier adapters

`server/notifiers.mjs` holds `{ name, enabled, notify(alert, context) }` adapters. `simulatedCall` is switched on. `telephonyStub` shows where a real voice or SMS provider would plug in, configured only from environment variables (`ALERTS_TELEPHONY_PROVIDER`, `ALERTS_TELEPHONY_API_KEY`, `ALERTS_TELEPHONY_FROM`); it is disabled, throws if called, and this repo holds no credentials. A real version needs consented phone numbers held by the clinic and sign-off on the wording first.

## Thirty-second demo

1. On the laptop: `node alerts/server/relay.mjs`, then open `http://localhost:5199/alerts/demo/trigger.html`. Ghost Gum Lagoon is already selected: much more than usual in November 2025.
2. On a phone on the same wifi, scan the QR code under "Ring a real phone" (it opens the parents app for that community), and turn on "Get a call if something serious happens in my community". The trigger page now says "1 phone has calls turned on".
3. On the laptop, type the approving person's name and press "Call families in Ghost Gum Lagoon".
4. The phone rings. Accept: the clinic's message is read aloud and shown with the "Come to the clinic" card.

No phone in the room, or no wifi: open the parents app (or `demo/phone.html`) in a second browser window on the laptop instead. Steps 3 and 4 are the same.

## Good to know

- The phone must have the page open and the screen on; a browser cannot ring from the background. A real service would use the telephony adapter for that.
- Sound needs one tap on the page first (the opt-in tap counts). On an iPhone the silent switch also mutes the ringtone; the screen still shows the call.
- Speech uses the device's own voices, so it works with no internet.
- A named clinic person must approve every alert: the client and the relay both refuse an alert without `approvedBy`.
- The relay keeps nothing on disk and has open CORS. It is a demo relay, not a production service.
- The data is synthetic. No real people, communities or clinics.

## Rebuild the hotspot list

```bash
python3 alerts/scripts/build_hotspots.py
```
