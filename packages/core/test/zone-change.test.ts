import { beforeAll, describe, expect, it } from "vitest";
import {
  SHADE_ZONE_CHANGE_DELAY_MS,
  SHADE_ZONE_DEFAULT_RADIUS_M,
  applyDueZoneChange,
  attachShadeZone,
  cancelZoneChange,
  decryptShadeZone,
  deriveZoneChangeKey,
  encryptVault,
  evaluateZoneChange,
  hasShadeZone,
  readEncryptedShadeZone,
  readPendingZoneChange,
  requestZoneChange,
  type EncryptedVaultV1,
  type PendingZoneChange,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

const OLD = { latitude: 41.8781, longitude: -87.6298, radiusMeters: SHADE_ZONE_DEFAULT_RADIUS_M };
const NEW = { latitude: 40.0, longitude: -88.0, radiusMeters: 200 };
const T0 = 1_800_000_000_000;

let base: EncryptedVaultV1;
let key: Uint8Array;

beforeAll(async () => {
  const v = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
  base = await attachShadeZone(v, OLD);
  key = deriveZoneChangeKey(TEST_ONLY_MNEMONIC_24);
});

function tamper(vault: EncryptedVaultV1, patch: Partial<PendingZoneChange>): EncryptedVaultV1 {
  return { ...vault, pendingZoneChange: { ...readPendingZoneChange(vault)!, ...patch } };
}

describe("Shade Zone change delay", () => {
  it("exports a 48 hour default", () => {
    expect(SHADE_ZONE_CHANGE_DELAY_MS).toBe(48 * 3600 * 1000);
  });

  it("refuses a change when no zone is set, and a second change while one is pending", async () => {
    const noZone = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    await expect(requestZoneChange(noZone, key, NEW, T0)).rejects.toThrow(/no Shade Zone/);
    const pending = await requestZoneChange(base, key, NEW, T0);
    await expect(requestZoneChange(pending, key, null, T0)).rejects.toThrow(/already pending/);
  });

  it("does not apply before the delay; the old zone keeps gating", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const before = T0 + SHADE_ZONE_CHANGE_DELAY_MS - 1;
    const state = evaluateZoneChange(pending, key, before);
    expect(state).toMatchObject({ status: "pending", action: "replace", requestedAt: T0 });
    const r = applyDueZoneChange(pending, key, before);
    expect(r.applied).toBe(false);
    expect(await decryptShadeZone(readEncryptedShadeZone(r.vault)!)).toEqual(OLD);
    expect(readPendingZoneChange(r.vault)).not.toBeNull();
  });

  it("applies exactly after the delay and clears the pending record", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const r = applyDueZoneChange(pending, key, T0 + SHADE_ZONE_CHANGE_DELAY_MS);
    expect(r.applied).toBe(true);
    expect(await decryptShadeZone(readEncryptedShadeZone(r.vault)!)).toEqual(NEW);
    expect(readPendingZoneChange(r.vault)).toBeNull();
    expect(evaluateZoneChange(r.vault, key, T0 + SHADE_ZONE_CHANGE_DELAY_MS).status).toBe("none");
  });

  it("removal is also delayed, then removes the zone", async () => {
    const pending = await requestZoneChange(base, key, null, T0);
    expect(evaluateZoneChange(pending, key, T0 + 1)).toMatchObject({ status: "pending", action: "remove" });
    const early = applyDueZoneChange(pending, key, T0 + 1000);
    expect(early.applied).toBe(false);
    expect(hasShadeZone(early.vault)).toBe(true);
    const late = applyDueZoneChange(pending, key, T0 + SHADE_ZONE_CHANGE_DELAY_MS + 1);
    expect(late.applied).toBe(true);
    expect(hasShadeZone(late.vault)).toBe(false);
    expect(readPendingZoneChange(late.vault)).toBeNull();
  });

  it("cancel during the delay keeps the old zone and never applies later", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const cancelled = cancelZoneChange(pending);
    expect(evaluateZoneChange(cancelled, key, T0 + 10 * SHADE_ZONE_CHANGE_DELAY_MS).status).toBe("none");
    const r = applyDueZoneChange(cancelled, key, T0 + 10 * SHADE_ZONE_CHANGE_DELAY_MS);
    expect(r.applied).toBe(false);
    expect(await decryptShadeZone(readEncryptedShadeZone(r.vault)!)).toEqual(OLD);
    // A new request is allowed after cancelling.
    await expect(requestZoneChange(cancelled, key, NEW, T0)).resolves.toBeDefined();
  });

  it("rejects a backdated record (requestedAt/effectiveAt edited in storage)", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const p = readPendingZoneChange(pending)!;
    const forged = tamper(pending, { requestedAt: p.requestedAt - SHADE_ZONE_CHANGE_DELAY_MS, effectiveAt: p.effectiveAt - SHADE_ZONE_CHANGE_DELAY_MS });
    const now = T0 + 1000;
    expect(evaluateZoneChange(forged, key, now)).toMatchObject({ status: "invalid", reason: "bad-mac" });
    const r = applyDueZoneChange(forged, key, now);
    expect(r.applied).toBe(false);
    expect(await decryptShadeZone(readEncryptedShadeZone(r.vault)!)).toEqual(OLD);
  });

  it("rejects an edited action, a swapped new zone and a wrong key", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const late = T0 + SHADE_ZONE_CHANGE_DELAY_MS + 5;
    expect(evaluateZoneChange(tamper(pending, { action: "remove", newZone: null }), key, late)).toMatchObject({ reason: "bad-mac" });
    const other = readPendingZoneChange(await requestZoneChange(base, key, { ...NEW, latitude: 10 }, T0))!;
    expect(evaluateZoneChange(tamper(pending, { newZone: other.newZone }), key, late)).toMatchObject({ reason: "bad-mac" });
    const wrongKey = deriveZoneChangeKey(TEST_ONLY_MNEMONIC_24.replace("art", "about"));
    expect(evaluateZoneChange(pending, wrongKey, late)).toMatchObject({ reason: "bad-mac" });
  });

  it("rejects a malformed record and a record replayed against a different zone state", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const malformed = { ...pending, pendingZoneChange: { junk: true } } as unknown as EncryptedVaultV1;
    expect(evaluateZoneChange(malformed, key, T0)).toMatchObject({ reason: "format" });
    const otherBase = await attachShadeZone(base, { ...OLD, latitude: 1 });
    const replay = { ...otherBase, pendingZoneChange: pending.pendingZoneChange } as EncryptedVaultV1;
    expect(evaluateZoneChange(replay, key, T0 + SHADE_ZONE_CHANGE_DELAY_MS)).toMatchObject({ reason: "base-mismatch" });
  });

  it("refuses to apply when the clock went backwards past the request time", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const state = evaluateZoneChange(pending, key, T0 - 1);
    expect(state).toMatchObject({ status: "invalid", reason: "clock-backwards" });
    const r = applyDueZoneChange(pending, key, T0 - 1);
    expect(r.applied).toBe(false);
    expect(readPendingZoneChange(r.vault)).not.toBeNull();
    // Clock restored: it proceeds normally.
    expect(evaluateZoneChange(pending, key, T0 + 1).status).toBe("pending");
  });

  it("stores no plaintext coordinates in the pending record", async () => {
    const pending = await requestZoneChange(base, key, NEW, T0);
    const json = JSON.stringify(pending.pendingZoneChange);
    expect(json).not.toContain("40.0");
    expect(json).not.toContain("latitude");
  });
});
