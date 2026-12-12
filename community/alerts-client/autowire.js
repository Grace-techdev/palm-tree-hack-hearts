/**
 * Drop-in wiring for a host app that exposes the Palm Tree opt-in hook.
 *
 * The host app owns the opt-in switch and tells this module about the family's choice:
 *   - window.PalmTreeCommunity.current() -> { optedIn, communityId, communityName, clinic }
 *   - a "palm-tree:alert-optin" event on window whenever the choice changes
 *   - window.PalmTreeCommunity.mount() -> the element the incoming call fills
 *
 * Load it once, after the app script:
 *   <script type="module" src="../alerts/client/autowire.js"></script>
 */
import { subscribe, mountIncomingCall, unlockAudio } from "./family-alerts.js";

const EVENT = (window.PalmTreeCommunity && window.PalmTreeCommunity.alertEvent) || "palm-tree:alert-optin";
let stop = null;
let listeningFor = null;

function container() {
  const host = window.PalmTreeCommunity;
  return (host && typeof host.mount === "function" && host.mount()) || document.body;
}

function apply(detail) {
  const wanted = detail && detail.optedIn && detail.communityId ? detail.communityId : null;
  if (wanted === listeningFor) { return; }
  if (stop) { stop(); stop = null; }
  listeningFor = wanted;
  if (!wanted) { return; }
  stop = subscribe({
    communityId: wanted,
    onCall: function (alert) {
      // Fill in names the host app already knows, in case the sender left them out.
      if (!alert.communityName && detail.communityName) { alert.communityName = detail.communityName; }
      mountIncomingCall(container(), alert);
    },
    onStatus: function (status) { window.dispatchEvent(new CustomEvent("palm-tree:alert-status", { detail: { status: status, communityId: wanted } })); }
  });
}

window.addEventListener(EVENT, function (e) { apply(e.detail); });

// Sound only plays after a tap. The opt-in tap (or any other tap) unlocks it.
["pointerdown", "keydown"].forEach(function (type) {
  window.addEventListener(type, function () { unlockAudio(); }, { passive: true });
});

if (window.PalmTreeCommunity && typeof window.PalmTreeCommunity.current === "function") {
  apply(window.PalmTreeCommunity.current());
}

window.PalmTreeAlerts = { ready: true, listeningFor: function () { return listeningFor; } };
