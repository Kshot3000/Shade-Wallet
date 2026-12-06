import { describe, expect, it } from "vitest";
import { collectAndroidRiskSignals } from "../src/fraud-signals.js";
import type { LocationSample } from "../src/native-location.js";

const device = {
  suPathVisible: false, testKeys: false, emulatorHint: true, hookClassVisible: false,
  hookLibraryVisible: null, developerOptionsEnabled: true,
};
const bridge = { snapshot: async () => device, sampleMotion: async () => ({ motion: "low-motion" as const }) };
const start = {
  fix: { latitude: 0, longitude: 0, accuracyMeters: 5, provider: "gps", mocked: false, ageMillis: 10,
    fixElapsedMillis: 10_000, fixWallMillis: 1_000_000 },
  developerOptionsEnabled: true,
} satisfies LocationSample;

describe("Android risk input", () => {
  it("returns device and mock hints without making an unlock decision", async () => {
    const result = await collectAndroidRiskSignals(null, { ...start, fix: { ...start.fix, mocked: true } }, bridge);
    expect(result.device).toEqual(device);
    expect(result.location).toEqual({
      osMockLocation: true, timeReversed: null, wallClockJump: null, highImpliedSpeed: null,
    });
    expect(result.highSpeedWithLowMotion).toBeNull();
    expect(result).not.toHaveProperty("allowed");
  });

  it("scores a jump only after subtracting both fixes' uncertainty", async () => {
    const next = { ...start, fix: { ...start.fix, longitude: 0.0011, fixElapsedMillis: 11_000, fixWallMillis: 1_001_000 } };
    expect((await collectAndroidRiskSignals(start, next, bridge)).location.highImpliedSpeed).toBe(false);
    next.fix.longitude = 0.003;
    expect(await collectAndroidRiskSignals(start, next, bridge)).toMatchObject({
      highSpeedWithLowMotion: true, location: { highImpliedSpeed: true, wallClockJump: false },
    });
  });

  it("reports time anomalies independently of motion and location speed", async () => {
    const backwards = { ...start, fix: { ...start.fix, fixElapsedMillis: 9_000 } };
    expect((await collectAndroidRiskSignals(start, backwards, bridge)).location.timeReversed).toBe(true);
    const ahead = { ...start, fix: { ...start.fix, fixElapsedMillis: 11_000, fixWallMillis: 1_030_000 } };
    expect((await collectAndroidRiskSignals(start, ahead, bridge)).location.wallClockJump).toBe(true);
  });

  it("preserves unavailable inputs if Android refuses a snapshot or sensor sample", async () => {
    const unavailable = async () => { throw new Error("not available"); };
    expect(await collectAndroidRiskSignals(null, null, { snapshot: unavailable, sampleMotion: unavailable }))
      .toMatchObject({ device: null, motion: "unavailable", highSpeedWithLowMotion: null });
  });
});
