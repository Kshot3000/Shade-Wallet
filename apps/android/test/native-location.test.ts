import { describe, expect, it } from "vitest";
import { checkNativeZone, type LocationSample } from "../src/native-location.js";

const zone = { latitude: 0, longitude: 0, radiusMeters: 50 };
const fix = { provider: "fused", latitude: 0, longitude: 0, accuracyMeters: 5, mocked: false, ageMillis: 10 };
const read = (sample: LocationSample) => ({ currentFix: async () => sample });

describe("native location adapter", () => {
  it("scores a fresh fused fix as weak", async () => {
    expect(await checkNativeZone(zone, read({ fix, developerOptionsEnabled: false })))
      .toEqual({ allowed: true, confidence: "weak", developerOptionsEnabled: false });
  });

  it("refuses an OS-flagged mock even with developer options off", async () => {
    expect(await checkNativeZone(zone, read({ fix: { ...fix, mocked: true }, developerOptionsEnabled: false })))
      .toEqual({ allowed: false, reason: "mock-location" });
  });

  it("refuses missing fixes", async () => {
    expect(await checkNativeZone(zone, read({ fix: null, developerOptionsEnabled: true })))
      .toEqual({ allowed: false, reason: "unavailable" });
  });

  it("fails closed on permission or bridge errors", async () => {
    const location = { currentFix: async () => { throw new Error("permission-denied"); } };
    expect(await checkNativeZone(zone, location)).toEqual({ allowed: false, reason: "unavailable" });
  });
});
