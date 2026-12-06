import type { GeoFix } from "@shade-wallet/core";

export type GeoGateError = Error & { gate: "permission-denied" | "unavailable" };

/** One fresh browser geolocation fix (no cached position). Shared by the popup and the approve window. */
export function readBrowserFix(): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      const err = new Error("unavailable") as GeoGateError;
      err.gate = "unavailable";
      reject(err);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: typeof pos.coords.accuracy === "number" ? pos.coords.accuracy : null,
        });
      },
      (err) => {
        const gate = err.code === err.PERMISSION_DENIED ? "permission-denied" : "unavailable";
        const wrapped = new Error(gate) as GeoGateError;
        wrapped.gate = gate;
        reject(wrapped);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  });
}

export function geoGateOf(err: unknown): "permission-denied" | "unavailable" | null {
  return err && typeof err === "object" && "gate" in err ? (err as GeoGateError).gate : null;
}
