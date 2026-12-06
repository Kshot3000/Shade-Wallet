import { registerPlugin } from "@capacitor/core";
import type { ShadeZone } from "@shade-wallet/core";
import { scoreZone, type ZoneDecision, type ZoneEvidence } from "./score-zone.js";

export type LocationSample = Pick<ZoneEvidence, "fix" | "developerOptionsEnabled">;
type LocationPlugin = { currentFix(): Promise<LocationSample> };

const nativeLocation = registerPlugin<LocationPlugin>("ShadeLocation");

export async function checkNativeZone(
  zone: ShadeZone,
  location: LocationPlugin = nativeLocation,
): Promise<ZoneDecision> {
  let sample: LocationSample;
  try {
    sample = await location.currentFix();
  } catch {
    return { allowed: false, reason: "unavailable" };
  }

  return scoreZone(zone, {
    ...sample,
    wifiMatch: false,
    beaconMatch: false,
    authenticatedTagMatch: false,
  });
}
