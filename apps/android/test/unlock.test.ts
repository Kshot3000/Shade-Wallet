import { describe, expect, it, vi } from "vitest";
import {
  decryptVaultAny, encryptBaselineVault, encryptBaselineVaultV2, hasLiveZone, zoneSecretCandidates, generateWalletMnemonic, isEncryptedVaultV2,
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
    expect(hasLiveZone(v2)).toBe(true);
    expect("shadeZone" in v2).toBe(false);
    const shares = {
      passkey: new Uint8Array(32).fill(1), zoneCandidates: zoneSecretCandidates(zone, v2.keySplit.zoneGrid!),
      device: new Uint8Array(32).fill(5),
    };
    await decryptVaultAny(v2, password, shares);
    await expect(decryptVaultAny(v2, password, { ...shares, device: new Uint8Array(32) })).rejects.toThrow();

    // Next unlock on the v2 record needs the device share too.
    const locate = vi.fn(async () => ({
      decision: { allowed: true as const, confidence: "weak" as const, developerOptionsEnabled: false },
      fix: { latitude: 0, longitude: 0, accuracyMeters: 10 },
    }));
    const next = androidUnlock({ ...record, vault: v2 }, prf, check, () => {}, { device, locate, testOnlyKdf: { N: 1024 } });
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
    const locate = async () => ({
      decision: { allowed: true as const, confidence: "weak" as const, developerOptionsEnabled: false },
      fix: { latitude: 0, longitude: 0, accuracyMeters: 10 },
    });
    const stuck = androidUnlock({ ...record, vault: v2! }, prf, check, () => {}, { locate });
    await stuck.checkLocation();
    stuck.enterPassword(password);
    await expect(stuck.finish()).rejects.toThrow();
    expect(stuck.stage).toBe("closed");
  });

  describe("live-zone v2 wallet", () => {
    const password = "wallet-test-password";
    const prfShare = () => new Uint8Array(32).fill(1);
    const prf: PrfProvider = {
      create: async () => ({ credentialId: new Uint8Array([1]), share: prfShare() }),
      evaluate: vi.fn(async () => prfShare()),
    };
    const ok = { allowed: true as const, confidence: "weak" as const, developerOptionsEnabled: false };
    const home = { latitude: 41.8781, longitude: -87.6298, accuracyMeters: 10 };
    async function live(deviceByte = 5) {
      const { vault, recoveryCode } = await encryptBaselineVaultV2(generateWalletMnemonic(), password, {
        prf, shadeZone: { ...home, radiusMeters: 100 }, deviceShare: new Uint8Array(32).fill(deviceByte),
      }, { testOnlyKdf: { N: 1024 } });
      const record = { version: 1 as const, walletId: "a".repeat(32), network: "preview" as const, vault, deviceShare: { version: 1 as const, iv: "x", ciphertext: "y" } };
      const device = { read: async () => new Uint8Array(32).fill(5) };
      const make = (fix: typeof home | undefined, onUnlocked = (_m: string) => {}) => androidUnlock(record, prf, undefined, onUnlocked, {
        device,
        locate: async () => fix ? { decision: ok, fix } : { decision: { allowed: false as const, reason: "unavailable" as const } },
      });
      return { record, make, recoveryCode };
    }

    it("opens with a fix in the zone, with passkey or recovery code, and exposes the exact zone only while open", async () => {
      const { make, recoveryCode } = await live();
      const unlock = make({ ...home, latitude: home.latitude + 0.0004 });
      await unlock.checkLocation();
      unlock.enterPassword(password);
      await unlock.finish();
      expect(unlock.stage).toBe("open");
      expect(unlock.zone).toMatchObject({ latitude: home.latitude, radiusMeters: 100 });
      unlock.lock();
      expect(unlock.zone).toBeUndefined();

      const viaCode = make(home);
      await viaCode.checkLocation();
      viaCode.enterPassword(password);
      await viaCode.finish(recoveryCode);
      expect(viaCode.stage).toBe("open");
    });

    it("stays locked with a fix outside the zone, even with the right password and passkey", async () => {
      const { make } = await live();
      const unlock = make({ ...home, latitude: home.latitude + 0.05 });
      await unlock.checkLocation();
      unlock.enterPassword(password);
      await expect(unlock.finish()).rejects.toThrow();
      expect(unlock.stage).toBe("closed");
    });

    it("stays locked without a fix", async () => {
      const { make } = await live();
      await expect(make(undefined).checkLocation()).rejects.toThrow(/location fix/);
    });

    it("stays locked when the Keystore share differs", async () => {
      const { record } = await live(6);
      const unlock = androidUnlock(record, prf, undefined, () => {}, {
        device: { read: async () => new Uint8Array(32).fill(5) }, locate: async () => ({ decision: ok, fix: home }),
      });
      await unlock.checkLocation();
      unlock.enterPassword(password);
      await expect(unlock.finish()).rejects.toThrow();
    });
  });
});
