import { describe, expect, it, vi } from "vitest";
import {
  addDeviceRecoveryWrap, reenrollDeviceShare, zoneSecretCandidates, encryptBaselineVaultV2, generateWalletMnemonic, readPendingZoneMove, cancelLiveZoneMove,
  requestLiveZoneMove, SHADE_ZONE_MOVE_DELAY_MS, type EncryptedVaultV2, type PrfProvider,
} from "@shade-wallet/core";
import { androidUnlock } from "../src/unlock.js";
import { formatRemaining, zoneMoveBannerText, ZONE_MOVE_DONE_MESSAGE } from "../src/zone-banner.js";

const password = "wallet-test-password";
const share = () => new Uint8Array(32).fill(1);
const prf: PrfProvider = { create: async () => ({ credentialId: new Uint8Array([1]), share: share() }), evaluate: vi.fn(async () => share()) };
const ok = { allowed: true as const, confidence: "weak" as const, developerOptionsEnabled: false };
const home = { latitude: 41.8781, longitude: -87.6298, accuracyMeters: 10 };
const T0 = 1_800_000_000_000;
const device = { read: async () => new Uint8Array(32).fill(5) };

async function setup(newZone: { latitude: number; longitude: number; radiusMeters: number }) {
  const mnemonic = generateWalletMnemonic();
  const { vault } = await encryptBaselineVaultV2(mnemonic, password, {
    prf, shadeZone: { ...home, radiusMeters: 100 }, deviceShare: new Uint8Array(32).fill(5),
  }, { testOnlyKdf: { N: 1024 } });
  const pending = requestLiveZoneMove(vault, mnemonic, newZone, T0);
  const record = { version: 1 as const, walletId: "a".repeat(32), network: "preview" as const, vault: pending as EncryptedVaultV2, deviceShare: { version: 1 as const, iv: "x", ciphertext: "y" } };
  const moved = vi.fn();
  const make = (fix: typeof home, now: number) => androidUnlock(record, prf, undefined, () => {}, {
    device, now: () => now, onZoneMoved: moved, testOnlyKdf: { N: 1024 },
    locate: async () => ({ decision: ok, fix }),
  });
  async function open(u: ReturnType<typeof make>) {
    await u.checkLocation(); u.enterPassword(password); await u.finish();
  }
  return { record, make, open, moved, mnemonic };
}

const nearNew = { latitude: home.latitude + 0.0004, longitude: home.longitude, radiusMeters: 100 }; // overlaps the old zone
const farNew = { latitude: home.latitude + 0.02, longitude: home.longitude, radiusMeters: 100 };

describe("Android unlock completes a due Shade Zone move", () => {
  it("auto-completes after 48h when the unlock fix is inside the new zone", async () => {
    const { record, make, open, moved } = await setup(nearNew);
    const u = make({ ...home, latitude: home.latitude + 0.0004 }, T0 + SHADE_ZONE_MOVE_DELAY_MS);
    await open(u);
    expect(u.stage).toBe("open");
    expect(u.zoneMoved).toBe(true);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(readPendingZoneMove(record.vault)).toBeNull();
    expect(u.zone).toMatchObject({ latitude: nearNew.latitude });
    u.lock();
    expect(u.zoneMoved).toBe(false);
  });

  it("does nothing before 48h", async () => {
    const { record, make, open, moved } = await setup(nearNew);
    const u = make({ ...home, latitude: home.latitude + 0.0004 }, T0 + SHADE_ZONE_MOVE_DELAY_MS - 1);
    await open(u);
    expect(u.zoneMoved).toBe(false);
    expect(moved).not.toHaveBeenCalled();
    expect(readPendingZoneMove(record.vault)).not.toBeNull();
  });

  it("completes a FAR move after 48h from the old zone, then only the new zone opens it", async () => {
    const { record, make, open, moved, mnemonic } = await setup(farNew);
    const u = make(home, T0 + SHADE_ZONE_MOVE_DELAY_MS + 1000);
    await open(u);
    expect(u.stage).toBe("open");
    expect(u.zoneMoved).toBe(true);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(readPendingZoneMove(record.vault)).toBeNull();
    expect(u.zone).toMatchObject({ latitude: farNew.latitude });
    u.lock();
    // Old place no longer opens the wallet; the new place does.
    const old = make(home, T0 + SHADE_ZONE_MOVE_DELAY_MS + 2000);
    await expect(open(old)).rejects.toThrow();
    const atNew = make({ ...home, latitude: farNew.latitude }, T0 + SHADE_ZONE_MOVE_DELAY_MS + 3000);
    await open(atNew);
    expect(atNew.stage).toBe("open");
    expect(mnemonic).toBeTruthy();
  });

  it("a cancelled far move never completes", async () => {
    const { record, make, open, moved } = await setup(farNew);
    record.vault = cancelLiveZoneMove(record.vault);
    const u = make(home, T0 + SHADE_ZONE_MOVE_DELAY_MS + 1000);
    await open(u);
    expect(u.zoneMoved).toBe(false);
    expect(moved).not.toHaveBeenCalled();
  });

  it("a tampered pending record does not complete", async () => {
    const { record, make, open, moved } = await setup(farNew);
    const pm = record.vault.pendingZoneMove as { effectiveAt: number };
    record.vault = { ...record.vault, pendingZoneMove: { ...pm, effectiveAt: T0 } } as EncryptedVaultV2;
    const u = make(home, T0 + 1000);
    await open(u);
    expect(u.zoneMoved).toBe(false);
    expect(moved).not.toHaveBeenCalled();
  });
});

describe("zone move banner wording", () => {
  it("shows time remaining while pending", () => {
    const t = zoneMoveBannerText({ status: "pending", effectiveAt: 3 * 3600_000 }, 0, () => "Dec 7, 3:00 AM");
    expect(t).toBe("Shade Zone move pending — completes after Dec 7, 3:00 AM (3 h 0 min left). Cancel it below if this wasn't you.");
  });
  it("tells the user the move finishes on unlock from anywhere when due", () => {
    expect(zoneMoveBannerText({ status: "due", effectiveAt: 1 }, 5)).toMatch(/unlock in your current zone and the wallet switches to the new zone\. You can do this from anywhere/);
  });
  it("is empty with no move and formats durations", () => {
    expect(zoneMoveBannerText({ status: "none" }, 0)).toBe("");
    expect(formatRemaining(48 * 3600_000)).toBe("2 days 0 h");
    expect(formatRemaining(61 * 60_000)).toBe("1 h 1 min");
    expect(formatRemaining(5)).toBe("1 min");
    expect(ZONE_MOVE_DONE_MESSAGE).toMatch(/complete/);
  });
});

describe("device recovery wrap backfill (#145-era vaults)", () => {
  async function legacy() {
    const mnemonic = generateWalletMnemonic();
    const { vault } = await encryptBaselineVaultV2(mnemonic, password, {
      prf, shadeZone: { ...home, radiusMeters: 100 }, deviceShare: new Uint8Array(32).fill(5),
    }, { testOnlyKdf: { N: 1024 } });
    const { deviceRecovery: _w, ...split } = vault.keySplit;
    return { vault: { ...vault, keySplit: split } as EncryptedVaultV2, mnemonic };
  }
  const makeRecord = (vault: EncryptedVaultV2) => ({ version: 1 as const, walletId: "a".repeat(32), network: "preview" as const, vault, deviceShare: { version: 1 as const, iv: "x", ciphertext: "y" } });

  it("adds the wrap on the next unlock with password + passkey + zone + device, without the recovery code", async () => {
    const { vault, mnemonic } = await legacy();
    const record = makeRecord(vault);
    const upgraded = vi.fn();
    const u = androidUnlock(record, prf, undefined, () => {}, {
      device, onVaultUpgraded: upgraded, testOnlyKdf: { N: 1024 }, locate: async () => ({ decision: ok, fix: home }),
    });
    await u.checkLocation(); u.enterPassword(password); await u.finish();
    expect(upgraded).toHaveBeenCalledTimes(1);
    expect(record.vault.keySplit.deviceRecovery).toBeDefined();
    const again = await addDeviceRecoveryWrap(record.vault, password, {} as never);
    expect(again).toBe(record.vault); // already wrapped: unchanged
    // The new wrap really works: re-enroll a device share from password + passkey share + zone.
    const re = await reenrollDeviceShare(record.vault, password, { passkey: share(), zoneCandidates: zoneSecretCandidates(home, record.vault.keySplit.zoneGrid!) },
      { enroll: async () => ({ share: new Uint8Array(32).fill(9), envelope: { version: 1, iv: "i", ciphertext: "c" } }) }, { testOnlyKdf: { N: 1024 } });
    expect(re.payload.mnemonic).toBe(mnemonic);
  });

  it("refuses to wrap with a wrong password", async () => {
    const { vault } = await legacy();
    await expect(addDeviceRecoveryWrap(vault, "not-the-password", { passkey: share(), device: new Uint8Array(32).fill(5), zone: new Uint8Array(32) })).rejects.toThrow(/could not be opened/);
  });
});
