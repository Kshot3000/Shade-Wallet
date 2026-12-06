import { describe, expect, it } from "vitest";
import { checkNativeZone, locateNativeFix, type LocationSample } from "../src/native-location.js";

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

  it("locateNativeFix returns a gated raw fix, and refuses mock, stale, inaccurate or missing fixes", async () => {
    const ok = await locateNativeFix(50, read({ fix, developerOptionsEnabled: false }));
    expect(ok.decision.allowed).toBe(true);
    expect(ok.fix).toEqual({ latitude: 0, longitude: 0, accuracyMeters: 5 });
    for (const bad of [{ ...fix, mocked: true }, { ...fix, ageMillis: 60_000 }, { ...fix, accuracyMeters: 500 }]) {
      const r = await locateNativeFix(50, read({ fix: bad, developerOptionsEnabled: false }));
      expect(r.decision.allowed).toBe(false);
      expect(r.fix).toBeUndefined();
    }
    expect((await locateNativeFix(50, read({ fix: null, developerOptionsEnabled: false }))).decision.allowed).toBe(false);
  });
});
