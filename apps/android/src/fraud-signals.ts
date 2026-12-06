import { registerPlugin } from "@capacitor/core";
import { haversineMeters } from "@shade-wallet/core";
import type { LocationSample } from "./native-location.js";

type DeviceSnapshot = {
  suPathVisible: boolean;
  testKeys: boolean;
  emulatorHint: boolean;
  hookClassVisible: boolean;
  hookLibraryVisible: boolean | null;
  developerOptionsEnabled: boolean;
};
type Motion = "motion-observed" | "low-motion" | "unavailable";
type DeviceSignalsBridge = {
  snapshot(): Promise<DeviceSnapshot>;
  sampleMotion(): Promise<{ motion: Motion }>;
};

const native = registerPlugin<DeviceSignalsBridge>("ShadeDeviceSignals");

type Fix = NonNullable<LocationSample["fix"]>;
function trustedCoordinates(fix: Fix): boolean {
  return Number.isFinite(fix.latitude) && Math.abs(fix.latitude) <= 90
    && Number.isFinite(fix.longitude) && Math.abs(fix.longitude) <= 180
    && fix.accuracyMeters !== null && Number.isFinite(fix.accuracyMeters) && fix.accuracyMeters > 0;
}

function locationHints(previous: Fix | null, current: Fix | null) {
  let timeReversed: boolean | null = null;
  let wallClockJump: boolean | null = null;
  let highImpliedSpeed: boolean | null = null;
  if (previous && current && previous.fixElapsedMillis !== undefined && current.fixElapsedMillis !== undefined) {
    const elapsedMillis = current.fixElapsedMillis - previous.fixElapsedMillis;
    if (Number.isFinite(elapsedMillis)) {
      timeReversed = elapsedMillis < 0;
      if (elapsedMillis > 0 && previous.fixWallMillis !== undefined && current.fixWallMillis !== undefined) {
        const wallDelta = current.fixWallMillis - previous.fixWallMillis;
        if (Number.isFinite(wallDelta)) wallClockJump = Math.abs(wallDelta - elapsedMillis) > 10_000;
      }
      if (elapsedMillis >= 1_000 && elapsedMillis <= 60_000 && trustedCoordinates(previous) && trustedCoordinates(current)) {
        const uncertainty = (previous.accuracyMeters ?? 0) + (current.accuracyMeters ?? 0);
        const minTravel = Math.max(0, haversineMeters(previous, current) - uncertainty);
        highImpliedSpeed = minTravel / (elapsedMillis / 1_000) > 120;
      }
    }
  }
  return { osMockLocation: current?.mocked ?? null, timeReversed, wallClockJump, highImpliedSpeed };
}

/** Optional signals only. This adapter stores no coordinates and makes no unlock decisions. */
export async function collectAndroidRiskSignals(
  previous: LocationSample | null,
  current: LocationSample | null,
  bridge: DeviceSignalsBridge = native,
) {
  const [device, motion] = await Promise.allSettled([bridge.snapshot(), bridge.sampleMotion()]);
  const recentMotion = motion.status === "fulfilled" ? motion.value.motion : "unavailable";
  const location = locationHints(previous?.fix ?? null, current?.fix ?? null);
  return {
    device: device.status === "fulfilled" ? device.value : null,
    motion: recentMotion,
    location,
    highSpeedWithLowMotion: location.highImpliedSpeed === null || recentMotion === "unavailable"
      ? null : location.highImpliedSpeed && recentMotion === "low-motion",
  };
}
