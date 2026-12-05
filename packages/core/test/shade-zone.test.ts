import { describe, expect, it } from "vitest";
import {
  SHADE_ZONE_DEFAULT_RADIUS_M,
  SHADE_ZONE_MIN_RADIUS_M,
  SHADE_ZONE_SPOOF_NOTICE,
  attachShadeZone,
  assertShadeZone,
  decryptShadeZone,
  decryptVault,
  encryptShadeZone,
  encryptVault,
  evaluateShadeZone,
  evaluateShadeZoneError,
  hasShadeZone,
  haversineMeters,
  isEncryptedVault,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

const CENTER = { latitude: 41.8781, longitude: -87.6298, radiusMeters: SHADE_ZONE_DEFAULT_RADIUS_M };

describe("Shade Zone distance and gate", () => {
  it("computes a known equatorial one-degree longitude distance", () => {
    const meters = haversineMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 });
    // 2 * 6371000 * asin(sin(0.5 * 1°)) = 6371000 * π / 180
    const expected = (6_371_000 * Math.PI) / 180;
    expect(Math.abs(meters - expected)).toBeLessThan(0.01);
  });

  it("is zero at the same point and symmetric", () => {
    expect(haversineMeters(CENTER, CENTER)).toBe(0);
    const a = haversineMeters(CENTER, { latitude: 41.879, longitude: -87.628 });
    const b = haversineMeters({ latitude: 41.879, longitude: -87.628 }, CENTER);
    expect(a).toBeCloseTo(b, 10);
  });

  it("rejects a radius below the 50 m minimum", () => {
    expect(() => assertShadeZone({ ...CENTER, radiusMeters: 49 })).toThrow(/at least 50/);
    expect(assertShadeZone(CENTER).radiusMeters).toBe(100);
  });

  it("enters Shade Mode when distance plus accuracy fits inside the radius", () => {
    const atCenter = evaluateShadeZone(CENTER, {
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
      accuracyMeters: 20,
    });
    expect(atCenter.ok).toBe(true);
    expect(atCenter.shadeMode).toBe(true);
    expect(atCenter.distanceMeters).toBe(0);
    expect(atCenter.message).toMatch(/Shade Mode/);
  });

  it("refuses a fix outside the zone, a low-accuracy fix, and a missing accuracy", () => {
    // About 1 km north of the center — clearly outside a 100 m zone.
    const outside = evaluateShadeZone(CENTER, {
      latitude: CENTER.latitude + 0.01,
      longitude: CENTER.longitude,
      accuracyMeters: 15,
    });
    expect(outside.ok).toBe(false);
    expect(outside.reason).toBe("outside-zone");
    expect(outside.message).toMatch(/outside your Shade Zone/i);
    expect(outside.shadeMode).toBe(false);

    const coarse = evaluateShadeZone(CENTER, {
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
      accuracyMeters: 150,
    });
    expect(coarse.ok).toBe(false);
    expect(coarse.reason).toBe("low-accuracy");

    const missing = evaluateShadeZone(CENTER, {
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
      accuracyMeters: null,
    });
    expect(missing.ok).toBe(false);
    expect(missing.reason).toBe("low-accuracy");
  });

  it("maps permission and unavailability errors to a closed gate", () => {
    const denied = evaluateShadeZoneError("permission-denied");
    expect(denied.ok).toBe(false);
    expect(denied.message).toMatch(/permission was denied/i);
    const unavailable = evaluateShadeZoneError("unavailable");
    expect(unavailable.ok).toBe(false);
    expect(unavailable.message).toMatch(/unavailable/i);
    expect(SHADE_ZONE_SPOOF_NOTICE).toMatch(/spoofed/i);
  });
});

describe("Shade Zone encryption on the vault blob", () => {
  it("round-trips coordinates and never stores them in plaintext", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    expect(hasShadeZone(vault)).toBe(false);
    const sealed = await attachShadeZone(vault, CENTER);
    expect(isEncryptedVault(sealed)).toBe(true);
    expect(hasShadeZone(sealed)).toBe(true);
    expect(sealed.ciphertext).toBe(vault.ciphertext);

    const dumped = JSON.stringify(sealed);
    expect(dumped.includes("latitude")).toBe(false);
    expect(dumped.includes("longitude")).toBe(false);
    expect(dumped.includes(String(CENTER.latitude))).toBe(false);
    expect(dumped.includes(String(CENTER.longitude))).toBe(false);
    expect(dumped).toMatch(/shade-zone-v1/);

    const opened = await decryptShadeZone(sealed.shadeZone!);
    expect(opened).toEqual(CENTER);

    const payload = await decryptVault(sealed, TEST_PASSWORD);
    expect(payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("leaves existing password-only vaults unchanged", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    expect(hasShadeZone(vault)).toBe(false);
    expect(vault.shadeZone).toBeUndefined();
    const payload = await decryptVault(vault, TEST_PASSWORD);
    expect(payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("rejects a tampered Shade Zone ciphertext", async () => {
    const record = await encryptShadeZone(CENTER);
    const raw = Buffer.from(record.ciphertext, "base64");
    raw[0] = raw[0]! ^ 0xff;
    const flipped = { ...record, ciphertext: raw.toString("base64") };
    await expect(decryptShadeZone(flipped)).rejects.toThrow(/could not be read/i);
  });
});
