/**
 * Tiny React wrapper. The module itself does not depend on React; only import this
 * file from a React app.
 *
 *   const status = useFamilyAlerts({ communityId, enabled: optedIn });
 */
import { useEffect, useState } from "react";
import { listenForCalls } from "./family-alerts.js";

/**
 * @param {{communityId: string|null, enabled: boolean, container?: HTMLElement|null, relayUrl?: string}} options
 * @returns {"off"|"relay"|"tab-only"|"reconnecting"} where calls can come from right now
 */
export function useFamilyAlerts(options) {
  const { communityId, enabled, container, relayUrl } = options;
  const [status, setStatus] = useState("off");
  useEffect(() => {
    if (!enabled || !communityId) { setStatus("off"); return undefined; }
    return listenForCalls({ communityId, container: container || undefined, relayUrl, onStatus: setStatus });
  }, [communityId, enabled, container, relayUrl]);
  return status;
}
