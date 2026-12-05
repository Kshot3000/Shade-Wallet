import { describe, expect, it } from "vitest";
import { scoreZone, type ZoneEvidence } from "../src/score-zone.js";

const zone = { latitude: 0, longitude: 0, radiusMeters: 50 };
const fix = { latitude: 0, longitude: 0, accuracyMeters: 5, provider: "gps", mocked: false, ageMillis: 100 };
const base: ZoneEvidence = { fix, developerOptionsEnabled: false, wifiMatch: false, beaconMatch: false, authenticatedTagMatch: false };

describe("Android Shade Zone evidence", () => {
  it("labels GPS alone weak", () => {
    expect(scoreZone(zone, base)).toMatchObject({ allowed: true, confidence: "weak" });
  });

  it.each(["wifiMatch", "beaconMatch"] as const)("treats %s as corroboration only", (anchor) => {
    expect(scoreZone(zone, { ...base, [anchor]: true })).toMatchObject({ confidence: "corroborated" });
  });

  it("credits a verified tag challenge separately from static identifiers", () => {
    expect(scoreZone(zone, { ...base, authenticatedTagMatch: true })).toMatchObject({ confidence: "authenticated-anchor" });
  });

  it("downgrades confidence when developer options are active", () => {
    expect(scoreZone(zone, { ...base, authenticatedTagMatch: true, developerOptionsEnabled: true }))
      .toEqual({ allowed: true, confidence: "weak", developerOptionsEnabled: true });
  });

  it.each([
    [null, "unavailable"],
    [{ ...fix, provider: "network" }, "unavailable"],
    [{ ...fix, mocked: true }, "mock-location"],
    [{ ...fix, ageMillis: 15_001 }, "stale-fix"],
    [{ ...fix, ageMillis: -1 }, "stale-fix"],
    [{ ...fix, ageMillis: Number.NaN }, "stale-fix"],
    [{ ...fix, longitude: 0.001 }, "outside-zone"],
    [{ ...fix, accuracyMeters: 60 }, "low-accuracy"],
    [{ ...fix, longitude: 0.00042 }, "outside-zone"],
  ] as const)("refuses %j despite all anchors matching", (candidate, reason) => {
    expect(scoreZone(zone, { ...base, fix: candidate, wifiMatch: true, beaconMatch: true, authenticatedTagMatch: true }))
      .toEqual({ allowed: false, reason });
  });
});
