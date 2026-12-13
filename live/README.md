# Live room

Second-screen sync for live demos: people scan a QR code, their phones join a room, and whatever the stage sends reaches every phone in the room within about a second, on 4G or any wifi. No server of ours is involved: Supabase Realtime carries the messages, and the pages can stay on a static host such as Vercel.

Experimental. Built after the hackathon to test whether this works well enough to reuse.

## What is in here

- `live-room.js`: the framework-free ES module. `joinRoom`, `roomFromUrl`, `roomLink`, `newRoomName`, and a debug panel.
- `live-config.js`: the Supabase project address, its publishable key and the default room.
- `lab.html`: a test bench on its own. The stage shows a QR code, how many phones are in the room, and the round-trip time of each phone; it can ping every phone or flash their screens.

## How it works

- **Broadcast** (Supabase Realtime) carries events. Each event is `{ id, type, data, from, sentAt }`.
- **Presence** counts who is in the room, split into phones and stages.
- A **BroadcastChannel** also carries events between tabs of the same browser, so a demo on one laptop works with no internet.
- Each event has an id, so a page that gets the same event twice (two routes) handles it once.
- One connection per room per page. The first `joinRoom` call for a room sets the page's role.

## Use it

```js
import { joinRoom, roomFromUrl, roomLink } from "../live/live-room.js";

// Stage: show a QR code for roomLink("../phone.html", room) and send events.
const stage = joinRoom(roomFromUrl(), { role: "stage", onPresence: (p) => showCount(p.phones) });
await stage.send("reveal", { slide: 3 });

// Phone: react to events.
joinRoom(roomFromUrl(), { role: "phone", onEvent: (evt, info) => { if (evt.type === "reveal") showSlide(evt.data.slide); } });
```

`send()` resolves to `{ ok, live, ms, phones }`: `ok` is true when Supabase acknowledged the message, and `phones` is how many phones were in the room at that moment.

## In this project

- The family alert call (`alerts/client/family-alerts.js`) uses it. Phones that opted in listen in the room, `triggerAlert` also sends to the room, and `sendLiveAlert` is there for code that posts to the relay itself.
- The Clinic Network "Call families" panel shows a QR code that opens the family app already in the room and signed up for that community, plus a live count of phones in the room.
- The relay serves this folder too, so `node alerts/server/relay.mjs` still runs everything locally.

## Try it

- Lab, on a laptop: open `/live/lab.html`, then scan its QR code with one or more phones. Press "Ping every phone" to see the round-trip time per phone, or "Flash every phone".
- The call: open `/clinics/`, pick a clinic, scan the QR code on the call panel with a phone, then press "Approve and call families".
- `?room=name` picks a room (letters, digits, `-` and `_`, 3 to 40 characters). Without it, pages use `defaultRoom` from `live-config.js`. The lab makes a fresh room each time.
- `?debug` adds a panel at the bottom left: room, role, connection state, phones and stages, and the last events with their route and delay. Tap it to hide the event list.
- `?notabs` turns off the same-browser route, so two tabs on one laptop talk only through Supabase, the way phones do.
- On a protected Vercel preview: make a shareable link in Vercel (Share, then "Anyone with the link"), and open the stage page with `?share=<token>&_vercel_share=<token>`, using the token from that link. Vercel removes `_vercel_share` after the first visit, but `?share=` stays, and the QR codes then carry the token so phones get in without a Vercel login. The free plan allows one shareable link.

Delays shown on a phone compare two different clocks, so they can be off by the gap between the clocks. The lab's round trip is measured on the stage's own clock and is the number to trust; one way is about half of it.

## Limits

- The page must be open and the screen on. A locked phone or a page in the background gets nothing until it comes back; this is not a push notification.
- Sound needs one tap on the phone first (a browser rule). Opening the call screen and pressing Accept counts.
- iPhones do not vibrate from a web page.
- Supabase free plan: 200 phones at once, 100 messages a second, 2 million messages a month. One stage event to 50 phones counts as 51 messages. A free project is paused after a long time without use; restore it in the Supabase dashboard before an event.

## Who can send

Rooms are public channels for now. Anyone who has the publishable key (it is in the page) and a room name can listen and send, so someone in the audience could send a fake call to every phone in the room. Room names are hard to guess, which is enough for testing. Before using it with a real audience:

1. Make the channel private (`config: { private: true }`) and add Realtime Authorization policies on `realtime.messages` that let phones receive but not send.
2. Send from the stage through a server function that holds the secret key and checks a PIN, using the Broadcast REST endpoint.

## Reuse in another project

Copy this folder and `alerts/client/qr.js` (for the QR code), point `live-config.js` at your own Supabase project, and keep the room name in the address (`?room=`).
