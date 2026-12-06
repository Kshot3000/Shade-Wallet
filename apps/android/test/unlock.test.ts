import { describe, expect, it, vi } from "vitest";
import {
  decryptVaultAny, deriveZoneSecret, encryptBaselineVault, generateWalletMnemonic, isEncryptedVaultV2,
  type EncryptedVaultV2, type PrfProvider,
} from "@shade-wallet/core";
import { androidUnlock } from "../src/unlock.js";
import type { ZoneDecision } from "../src/score-zone.js";

async function fixture() {
  const password = "wallet-test-password";
  const share = () => new Uint8Array(32).fill(1);
  const prf: PrfProvider = {
    create: async () => ({ credentialId: new Uint8Array([1]), share: share() }),
    evaluate: vi.fn(async () => share()),
  };
  const { vault, recoveryCode } = await encryptBaselineVault(generateWalletMnemonic(), password, {
    prf,
    shadeZone: { latitude: 0, longitude: 0, radiusMeters: 100 },
  }, { testOnlyKdf: { N: 1024 } });
  const check = vi.fn(async (): Promise<ZoneDecision> => ({ allowed: true, confidence: "weak", developerOptionsEnabled: false }));
  const unlock = androidUnlock({
    version: 1, walletId: "a".repeat(32), network: "preview", vault,
    deviceShare: { version: 1, iv: "", ciphertext: "" },
  }, prf, check);
  return { check, prf, unlock, password, recoveryCode };
}

describe("Android unlock", () => {
  it.each(["outside-zone", "mock-location"] as const)("stops at the zone gate on %s", async reason => {
    const { check, prf, unlock, password } = await fixture();
    check.mockResolvedValueOnce({ allowed: false, reason });
    await expect(unlock.checkLocation()).rejects.toThrow(reason === "mock-location" ? /Mock/ : /outside/);
    expect(unlock.stage).toBe("closed");
    expect(() => unlock.enterPassword(password)).toThrow();
    expect(prf.evaluate).not.toHaveBeenCalled();
  });

  it("requires the zone and password before invoking PRF, then can lock", async () => {
    const { prf, unlock, password } = await fixture();
    await expect(unlock.finish()).rejects.toThrow();
    await unlock.checkLocation();
    expect(unlock.stage).toBe("password");
    await expect(unlock.finish()).rejects.toThrow();
    expect(prf.evaluate).not.toHaveBeenCalled();
    unlock.enterPassword(password);
    await unlock.finish();
    expect(unlock.stage).toBe("open");
    unlock.lock();
    expect(unlock.stage).toBe("closed");
  });

  it("accepts the recovery code only after location and password", async () => {
    const { prf, unlock, password, recoveryCode } = await fixture();
    await unlock.checkLocation();
    unlock.enterPassword(password);
    await unlock.finish(recoveryCode);
    expect(unlock.stage).toBe("open");
    expect(prf.evaluate).not.toHaveBeenCalled();
  });

  it("rechecks location before releasing an unlocked view", async () => {
    const { check, unlock, password } = await fixture();
    await unlock.checkLocation();
    unlock.enterPassword(password);
    check.mockResolvedValueOnce({ allowed: true, confidence: "weak", developerOptionsEnabled: false });
    check.mockResolvedValueOnce({ allowed: false, reason: "outside-zone" });
    await expect(unlock.finish()).rejects.toThrow(/outside/);
    expect(unlock.stage).toBe("closed");
  });

  it("closes after a wrong password and does not retain that attempt", async () => {
    const { unlock } = await fixture();
    await unlock.checkLocation();
    unlock.enterPassword("incorrect password");
    await expect(unlock.finish()).rejects.toThrow();
    await expect(unlock.finish()).rejects.toThrow();
    expect(unlock.stage).toBe("closed");
  });

  it("upgrades a v1 wallet to vault v2 with the Keystore device share on unlock", async () => {
    const { prf, password } = await fixture();
    const zone = { latitude: 0, longitude: 0, radiusMeters: 100 };
    const { vault } = await encryptBaselineVault(generateWalletMnemonic(), password, { prf, shadeZone: zone }, { testOnlyKdf: { N: 1024 } });
    const device = { read: vi.fn(async () => new Uint8Array(32).fill(5)) };
    const upgraded: EncryptedVaultV2[] = [];
    const check = vi.fn(async (): Promise<ZoneDecision> => ({ allowed: true, confidence: "weak", developerOptionsEnabled: false }));
    const record = { version: 1 as const, walletId: "a".repeat(32), network: "preview" as const, vault, deviceShare: { version: 1 as const, iv: "x", ciphertext: "y" } };
    const unlock = androidUnlock(record, prf, check, () => {}, { device, onVaultUpgraded: v => upgraded.push(v), testOnlyKdf: { N: 1024 } });
    await unlock.checkLocation();
    unlock.enterPassword(password);
    await unlock.finish();
    expect(unlock.stage).toBe("open");
    expect(upgraded).toHaveLength(1);
    const v2 = upgraded[0]!;
    expect(isEncryptedVaultV2(v2)).toBe(true);
    expect(v2.keySplit.shares).toEqual(["password", "passkey", "zone", "device"]);
    const shares = { passkey: new Uint8Array(32).fill(1), zone: deriveZoneSecret(zone), device: new Uint8Array(32).fill(5) };
    await decryptVaultAny(v2, password, shares);
    await expect(decryptVaultAny(v2, password, { ...shares, device: new Uint8Array(32) })).rejects.toThrow();

    // Next unlock on the v2 record needs the device share too.
    const next = androidUnlock({ ...record, vault: v2 }, prf, check, () => {}, { device });
    await next.checkLocation();
    next.enterPassword(password);
    await next.finish();
    expect(next.stage).toBe("open");
    expect(device.read).toHaveBeenCalledTimes(2);
  });

  it("a v2 wallet stays locked without a device share provider", async () => {
    const { prf, password } = await fixture();
    const zone = { latitude: 0, longitude: 0, radiusMeters: 100 };
    const { vault } = await encryptBaselineVault(generateWalletMnemonic(), password, { prf, shadeZone: zone }, { testOnlyKdf: { N: 1024 } });
    let v2: EncryptedVaultV2 | undefined;
    const check = vi.fn(async (): Promise<ZoneDecision> => ({ allowed: true, confidence: "weak", developerOptionsEnabled: false }));
    const record = { version: 1 as const, walletId: "a".repeat(32), network: "preview" as const, vault, deviceShare: { version: 1 as const, iv: "x", ciphertext: "y" } };
    const first = androidUnlock(record, prf, check, () => {}, { device: { read: async () => new Uint8Array(32).fill(5) }, onVaultUpgraded: v => { v2 = v; }, testOnlyKdf: { N: 1024 } });
    await first.checkLocation();
    first.enterPassword(password);
    await first.finish();
    const stuck = androidUnlock({ ...record, vault: v2! }, prf, check);
    await stuck.checkLocation();
    stuck.enterPassword(password);
    await expect(stuck.finish()).rejects.toThrow();
    expect(stuck.stage).toBe("closed");
  });
});
