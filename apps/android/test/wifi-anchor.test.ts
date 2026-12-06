import { describe, expect, it, vi } from "vitest";
import { checkNativeZone } from "../src/native-location.js";
import { enrollWifiAnchor, matchesWifiAnchor } from "../src/wifi-anchor.js";

const hash = "A".repeat(43) + "=";
const salt = "B".repeat(43) + "=";
const anchor = { salt, hashes: [hash] };
const zone = { latitude: 0, longitude: 0, radiusMeters: 50 };
const fix = { provider: "gps", latitude: 0, longitude: 0, accuracyMeters: 5, mocked: false, ageMillis: 1 };
const reader = (mocked: boolean) => ({ currentFix: async () => ({ fix: { ...fix, mocked }, developerOptionsEnabled: false }) });

describe("Wi-Fi anchor", () => {
  it("enrolls only deduplicated salted hashes", async () => {
    const nearby = vi.fn(async () => ({ hashes: [hash, hash, "02:00:00:00:00:01"] }));
    const result = await enrollWifiAnchor({ nearby });
    expect(result?.hashes).toEqual([hash]);
    expect(result?.salt).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(nearby).toHaveBeenCalledWith({ salt: result?.salt });
  });

  it("does not enroll an empty scan", async () => {
    expect(await enrollWifiAnchor({ nearby: async () => ({ hashes: [] }) })).toBeNull();
  });

  it("matches with the enrollment salt", async () => {
    const nearby = vi.fn(async () => ({ hashes: [hash] }));
    expect(await matchesWifiAnchor(anchor, { nearby })).toBe(true);
    expect(nearby).toHaveBeenCalledWith({ salt });
  });

  it("treats failed scans as no supporting evidence", async () => {
    const nearby = async () => { throw new Error("permission denied"); };
    expect(await checkNativeZone(zone, reader(false), anchor, { nearby })).toMatchObject({ confidence: "weak" });
  });

  it("corroborates a passing fix without overriding a mock", async () => {
    const nearby = vi.fn(async () => ({ hashes: [hash] }));
    expect(await checkNativeZone(zone, reader(true), anchor, { nearby })).toEqual({ allowed: false, reason: "mock-location" });
    expect(nearby).not.toHaveBeenCalled();
    expect(await checkNativeZone(zone, reader(false), anchor, { nearby })).toMatchObject({ confidence: "corroborated" });
  });
});
