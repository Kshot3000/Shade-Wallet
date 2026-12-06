import { describe, expect, it, vi } from "vitest";
import { encryptBaselineVault, generateWalletMnemonic, type PrfProvider } from "@shade-wallet/core";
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
});
