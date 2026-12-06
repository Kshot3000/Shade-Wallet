import { registerPlugin } from "@capacitor/core";
import { assertShadeZone, type GeoFix, type ShadeZone } from "@shade-wallet/core";
import { scoreZone, type ZoneDecision, type ZoneEvidence } from "./score-zone.js";

import { matchesWifiAnchor, type WifiAnchor, type WifiPlugin } from "./wifi-anchor.js";

export type LocationSample = Pick<ZoneEvidence, "fix" | "developerOptionsEnabled">;
type LocationPlugin = { currentFix(): Promise<LocationSample> };

const nativeLocation = registerPlugin<LocationPlugin>("ShadeLocation");

export async function captureNativeZone(radiusMeters: number, location = nativeLocation): Promise<ShadeZone> {
  const sample = await location.currentFix();
  const { fix } = sample;
  if (!fix) throw new Error("A precise location fix is required to set up your Shade Zone.");
  const zone = assertShadeZone({ latitude: fix.latitude, longitude: fix.longitude, radiusMeters });
  const result = scoreZone(zone, { ...sample, wifiMatch: false, beaconMatch: false, authenticatedTagMatch: false });
  if (!result.allowed) {
    if (result.reason === "mock-location") throw new Error("Mock locations cannot set a Shade Zone.");
    throw new Error("A fresh, precise location fix inside the selected radius is required.");
  }
  return zone;
}

export async function checkNativeZone(
  zone: ShadeZone,
  location: LocationPlugin = nativeLocation,
  anchor?: WifiAnchor,
  wifi?: WifiPlugin,
): Promise<ZoneDecision> {
  let sample: LocationSample;
  try {
    sample = await location.currentFix();
  } catch {
    return { allowed: false, reason: "unavailable" };
  }

  const evidence = {
    ...sample,
    wifiMatch: false,
    beaconMatch: false,
    authenticatedTagMatch: false,
  };
  const gate = scoreZone(zone, evidence);
  if (!gate.allowed || !anchor || !await matchesWifiAnchor(anchor, wifi)) return gate;
  return scoreZone(zone, { ...evidence, wifiMatch: true });
}

/**
 * Live-zone vaults store no zone centre, so unlock needs the raw fix. The fix
 * still passes the same provider, mock, age and accuracy gates (checked against
 * a zone centred on the fix with the vault's public radius). Whether the fix is
 * really inside the zone is then decided by the vault key itself.
 */
export async function locateNativeFix(
  radiusMeters: number,
  location: LocationPlugin = nativeLocation,
  anchor?: WifiAnchor,
  wifi?: WifiPlugin,
): Promise<{ decision: ZoneDecision; fix?: GeoFix }> {
  let sample: LocationSample;
  try {
    sample = await location.currentFix();
  } catch {
    return { decision: { allowed: false, reason: "unavailable" } };
  }
  const { fix } = sample;
  if (!fix) return { decision: { allowed: false, reason: "unavailable" } };
  let zone: ShadeZone;
  try {
    zone = assertShadeZone({ latitude: fix.latitude, longitude: fix.longitude, radiusMeters });
  } catch {
    return { decision: { allowed: false, reason: "unavailable" } };
  }
  const decision = await checkNativeZone(zone, { currentFix: async () => sample }, anchor, wifi);
  return decision.allowed
    ? { decision, fix: { latitude: fix.latitude, longitude: fix.longitude, accuracyMeters: fix.accuracyMeters } }
    : { decision };
}
