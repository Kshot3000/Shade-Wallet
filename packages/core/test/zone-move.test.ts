import { describe, expect, it } from "vitest";
import {
  SHADE_ZONE_MOVE_DELAY_MS,
  cancelLiveZoneMove,
  completeLiveZoneMove,
  decodeRecoveryCode,
  decryptVaultV2,
  encryptBaselineVaultV2,
  evaluateLiveZoneMove,
  readPendingZoneMove,
  reenrollDeviceShare,
  requestLiveZoneMove,
  zoneSecretCandidates,
  type DeviceShareProvider,
  type EncryptedVaultV2,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

const oldZone = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
const newZone = { latitude: 40.7128, longitude: -74.006, radiusMeters: 100 };
const fixAt = (z: typeof oldZone) => ({ latitude: z.latitude, longitude: z.longitude, accuracyMeters: 10 });
const device = new Uint8Array(32).fill(9);
const T0 = 1_000_000;

async function make() {
  const prf = new Uint8Array(32).fill(7);
  const { vault, recoveryCode } = await encryptBaselineVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    shadeZone: oldZone,
    prf: { create: async () => ({ credentialId: new Uint8Array([1]), share: new Uint8Array(prf) }), evaluate: async () => new Uint8Array(prf) },
    deviceShare: device,
  }, { testOnlyKdf: TEST_KDF });
  return { vault: vault as EncryptedVaultV2, recoveryCode };
}
const sharesFor = (v: EncryptedVaultV2, code: string, fix = oldZone, dev = device) => ({
  passkey: decodeRecoveryCode(code), device: dev, zoneCandidates: zoneSecretCandidates(fix, v.keySplit.zoneGrid!),
});

describe("live-zone move (48h re-seal)", () => {
  it("records a pending move without any plaintext location, and cancel clears it", async () => {
    const { vault } = await make();
    const pending = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, newZone, T0);
    const text = JSON.stringify(pending.pendingZoneMove);
    expect(text).not.toContain("40.71");
    expect(text).not.toContain("74.00");
    expect(readPendingZoneMove(pending)!.effectiveAt).toBe(T0 + SHADE_ZONE_MOVE_DELAY_MS);
    expect(evaluateLiveZoneMove(pending, TEST_ONLY_MNEMONIC_24, T0 + 1).status).toBe("pending");
    expect(() => requestLiveZoneMove(pending, TEST_ONLY_MNEMONIC_24, newZone, T0)).toThrow(/already pending/);
    const cancelled = cancelLiveZoneMove(pending);
    expect(evaluateLiveZoneMove(cancelled, TEST_ONLY_MNEMONIC_24, T0).status).toBe("none");
    expect(cancelled.pendingZoneMove).toBeUndefined();
  });

  it("rejects completion before 48h, and a tampered record", async () => {
    const { vault, recoveryCode } = await make();
    const pending = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, newZone, T0);
    const input = { password: TEST_PASSWORD, shares: sharesFor(vault, recoveryCode), newFix: fixAt(newZone), testOnlyKdf: TEST_KDF };
    await expect(completeLiveZoneMove(pending, { ...input, nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS - 1 })).rejects.toThrow(/48-hour/);
    const forged = { ...pending, pendingZoneMove: { ...(pending.pendingZoneMove as object), effectiveAt: T0 } };
    expect(evaluateLiveZoneMove(forged as EncryptedVaultV2, TEST_ONLY_MNEMONIC_24, T0).status).toBe("invalid");
    await expect(completeLiveZoneMove(forged as EncryptedVaultV2, { ...input, nowMs: T0 + 1 })).rejects.toThrow();
  });

  it("re-seals under the new zone after 48h; the old zone no longer opens it", async () => {
    const { vault, recoveryCode } = await make();
    const pending = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, newZone, T0);
    const { vault: moved } = await completeLiveZoneMove(pending, {
      password: TEST_PASSWORD, shares: sharesFor(vault, recoveryCode), newFix: fixAt(newZone),
      nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS, testOnlyKdf: TEST_KDF,
    });
    expect(moved.pendingZoneMove).toBeUndefined();
    const atNew = { passkey: decodeRecoveryCode(recoveryCode), device, zoneCandidates: zoneSecretCandidates(newZone, moved.keySplit.zoneGrid!) };
    const p = await decryptVaultV2(moved, TEST_PASSWORD, atNew);
    expect(p.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect(p.shadeZone).toEqual(newZone);
    const atOld = { ...atNew, zoneCandidates: zoneSecretCandidates(oldZone, moved.keySplit.zoneGrid!) };
    await expect(decryptVaultV2(moved, TEST_PASSWORD, atOld)).rejects.toThrow();
  });

  it("completes a far move from the old zone alone (no new-zone fix), cancel and tamper still hold", async () => {
    const { vault, recoveryCode } = await make();
    const far = { latitude: -33.8688, longitude: 151.2093, radiusMeters: 100 };
    const pending = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, far, T0);
    const base = { password: TEST_PASSWORD, shares: sharesFor(vault, recoveryCode), testOnlyKdf: TEST_KDF };
    await expect(completeLiveZoneMove(pending, { ...base, nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS - 1 })).rejects.toThrow(/48-hour/);
    const { vault: moved, payload } = await completeLiveZoneMove(pending, { ...base, nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS });
    expect(payload.shadeZone).toEqual(far);
    expect(moved.pendingZoneMove).toBeUndefined();
    const atNew = { passkey: decodeRecoveryCode(recoveryCode), device, zoneCandidates: zoneSecretCandidates(far, moved.keySplit.zoneGrid!) };
    expect((await decryptVaultV2(moved, TEST_PASSWORD, atNew)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    const atOld = { ...atNew, zoneCandidates: zoneSecretCandidates(oldZone, moved.keySplit.zoneGrid!) };
    await expect(decryptVaultV2(moved, TEST_PASSWORD, atOld)).rejects.toThrow();
    // Needs the old zone: shares from the new place cannot start it.
    await expect(completeLiveZoneMove(pending, { ...base, shares: sharesFor(vault, recoveryCode, far), nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS })).rejects.toThrow();
    // Cancel: the old zone keeps working, nothing completes.
    const cancelled = cancelLiveZoneMove(pending);
    await expect(completeLiveZoneMove(cancelled, { ...base, nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS })).rejects.toThrow(/No Shade Zone move/);
    // Tamper: swapping the sealed target breaks the integrity check.
    const pm = pending.pendingZoneMove as { sealed: { nonce: string; ciphertext: string } };
    const other = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, newZone, T0).pendingZoneMove as typeof pm;
    const forged = { ...pending, pendingZoneMove: { ...pm, sealed: other.sealed } } as EncryptedVaultV2;
    await expect(completeLiveZoneMove(forged, { ...base, nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS })).rejects.toThrow();
  });

  it("requires the old zone and the new location", async () => {
    const { vault, recoveryCode } = await make();
    const pending = requestLiveZoneMove(vault, TEST_ONLY_MNEMONIC_24, newZone, T0);
    const base = { password: TEST_PASSWORD, newFix: fixAt(newZone), nowMs: T0 + SHADE_ZONE_MOVE_DELAY_MS, testOnlyKdf: TEST_KDF };
    // wrong (not the old) zone
    await expect(completeLiveZoneMove(pending, { ...base, shares: sharesFor(vault, recoveryCode, newZone) })).rejects.toThrow();
    // right old zone, but the new fix is elsewhere
    await expect(completeLiveZoneMove(pending, { ...base, shares: sharesFor(vault, recoveryCode), newFix: fixAt(oldZone) })).rejects.toThrow(/inside the new Shade Zone/);
    // low accuracy fix is refused by the zone gate
    await expect(completeLiveZoneMove(pending, { ...base, shares: sharesFor(vault, recoveryCode), newFix: { ...fixAt(newZone), accuracyMeters: 500 } })).rejects.toThrow();
  });
});

describe("lost device share: re-enroll via recovery code", () => {
  const provider = (fill = 5): DeviceShareProvider => ({
    enroll: async () => ({ share: new Uint8Array(32).fill(fill), envelope: { version: 1, iv: "aXY=", ciphertext: "Y3Q=" } }),
    read: async () => new Uint8Array(32).fill(fill),
  });

  it("re-enrolls with password + recovery code + zone, without the old device share", async () => {
    const { vault, recoveryCode } = await make();
    const lost = { passkey: decodeRecoveryCode(recoveryCode), zoneCandidates: zoneSecretCandidates(oldZone, vault.keySplit.zoneGrid!) };
    const out = await reenrollDeviceShare(vault, TEST_PASSWORD, lost, provider(5), { testOnlyKdf: TEST_KDF });
    expect(out.deviceShare.version).toBe(1);
    expect(out.vault.keySplit.deviceRecovery).toBeDefined();
    const s = { ...sharesFor(out.vault, recoveryCode), device: new Uint8Array(32).fill(5) };
    expect((await decryptVaultV2(out.vault, TEST_PASSWORD, s)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    // the old device share no longer opens the re-sealed vault
    await expect(decryptVaultV2(out.vault, TEST_PASSWORD, { ...s, device })).rejects.toThrow();
  });

  it("fails with a wrong recovery code, wrong password or wrong zone", async () => {
    const { vault, recoveryCode } = await make();
    const good = { passkey: decodeRecoveryCode(recoveryCode), zoneCandidates: zoneSecretCandidates(oldZone, vault.keySplit.zoneGrid!) };
    const bad = { ...good, passkey: new Uint8Array(32).fill(1) };
    await expect(reenrollDeviceShare(vault, TEST_PASSWORD, bad, provider(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(/could not be opened/);
    await expect(reenrollDeviceShare(vault, "wrong password!!", good, provider(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(/could not be opened/);
    const elsewhere = { ...good, zoneCandidates: zoneSecretCandidates(newZone, vault.keySplit.zoneGrid!) };
    await expect(reenrollDeviceShare(vault, TEST_PASSWORD, elsewhere, provider(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(/could not be opened/);
  });
});
