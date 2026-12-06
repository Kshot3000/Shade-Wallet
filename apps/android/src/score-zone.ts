import { evaluateShadeZone, type GeoFix, type ShadeZone } from "@shade-wallet/core";

type NativeFix = GeoFix & {
  provider: string;
  mocked: boolean;
  ageMillis: number;
  fixElapsedMillis?: number;
  fixWallMillis?: number;
};

export type ZoneEvidence = {
  fix: NativeFix | null;
  developerOptionsEnabled: boolean;
  wifiMatch: boolean;
  beaconMatch: boolean;
  authenticatedTagMatch: boolean;
};

export type ZoneDecision =
  | { allowed: false; reason: "unavailable" | "mock-location" | "stale-fix" | "outside-zone" | "low-accuracy" }
  | { allowed: true; confidence: "weak" | "corroborated" | "authenticated-anchor"; developerOptionsEnabled: boolean };

/** Anchors can corroborate an acceptable GNSS fix. They cannot replace it. */
export function scoreZone(zone: ShadeZone, evidence: ZoneEvidence): ZoneDecision {
  const { fix, developerOptionsEnabled } = evidence;
  if (!fix || (fix.provider !== "gps" && fix.provider !== "fused")) return { allowed: false, reason: "unavailable" };
  if (fix.mocked !== false) return { allowed: false, reason: "mock-location" };
  if (!Number.isFinite(fix.ageMillis) || fix.ageMillis < 0 || fix.ageMillis > 15_000) {
    return { allowed: false, reason: "stale-fix" };
  }
  const gate = evaluateShadeZone(zone, fix);
  if (!gate.ok) return { allowed: false, reason: gate.reason === "permission-denied" ? "unavailable" : gate.reason };

  // A static BLE advertisement or BSSID can be copied. Count them as one tier.
  const confidence = developerOptionsEnabled
    ? "weak"
    : evidence.authenticatedTagMatch
      ? "authenticated-anchor"
      : evidence.wifiMatch || evidence.beaconMatch
        ? "corroborated"
        : "weak";
  return { allowed: true, confidence, developerOptionsEnabled };
}
