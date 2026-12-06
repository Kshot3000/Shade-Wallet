import { describe, expect, it } from "vitest";
import {
  attachShadeZone, decryptShadeZone, deriveZoneChangeKey, generateWalletMnemonic, readEncryptedShadeZone,
  requestZoneChange, SHADE_ZONE_CHANGE_DELAY_MS, wipeBytes, type EncryptedVaultV1,
} from "@shade-wallet/core";
import { encryptVaultV2 } from "@shade-wallet/core";
import { androidZoneSettings } from "../src/zone-settings.js";

const oldZone = { latitude: 0, longitude: 0, radiusMeters: 100 };
const newZone = { latitude: 1, longitude: 1, radiusMeters: 100 };

async function fixture() {
  const mnemonic = generateWalletMnemonic();
  const base: EncryptedVaultV1 = {
    version: 1, kind: "shade-wallet-vault", kdf: "scrypt",
    kdfParams: { N: 1024, r: 8, p: 1, dkLen: 32, salt: "" }, cipher: "aes-256-gcm", nonce: "", ciphertext: "",
  };
  let vault = await attachShadeZone(base, oldZone);
  let time = 1_000;
  const settings = androidZoneSettings(() => vault, next => { vault = next; }, async () => newZone, () => time);
  return {
    settings,
    mnemonic,
    current: async () => decryptShadeZone(readEncryptedShadeZone(vault)!),
    advance: (delta: number) => { time += delta; },
    async importRemoval() {
      const key = deriveZoneChangeKey(mnemonic);
      try { vault = await requestZoneChange(vault, key, null, time); } finally { wipeBytes(key); }
    },
  };
}

describe("Android zone settings", () => {
  it("keeps the previous zone until a due move is applied after 48 hours", async () => {
    const { settings, mnemonic, current, advance } = await fixture();
    settings.open(mnemonic);
    await settings.move(100);
    expect(settings.status().status).toBe("pending");
    advance(SHADE_ZONE_CHANGE_DELAY_MS - 1);
    expect(settings.applyDue()).toBe(false);
    expect(await current()).toEqual(oldZone);
    advance(1);
    expect(settings.status().status).toBe("due");
    expect(settings.applyDue()).toBe(true);
    expect(await current()).toEqual(newZone);
  });

  it("can cancel while pending and leaves the current zone intact", async () => {
    const { settings, mnemonic, current, advance } = await fixture();
    settings.open(mnemonic);
    await settings.move(100);
    settings.cancel();
    advance(SHADE_ZONE_CHANGE_DELAY_MS);
    expect(settings.applyDue()).toBe(false);
    expect(await current()).toEqual(oldZone);
  });

  it("requires an unlocked session to change settings", async () => {
    const { settings, mnemonic } = await fixture();
    await expect(settings.move(100)).rejects.toThrow(/Unlock/);
    settings.open(mnemonic);
    settings.close();
    expect(() => settings.cancel()).toThrow(/Unlock/);
  });

  it("refuses even a correctly signed legacy removal record", async () => {
    const { settings, mnemonic, importRemoval, current, advance } = await fixture();
    await importRemoval();
    settings.open(mnemonic);
    advance(SHADE_ZONE_CHANGE_DELAY_MS);
    expect(settings.status().status).toBe("invalid");
    expect(settings.applyDue()).toBe(false);
    expect(await current()).toEqual(oldZone);
  });
});

describe("zone move on a live-zone vault", () => {
  it("is refused until a re-seal exists, leaving the vault untouched", async () => {
    const vault = await encryptVaultV2(generateWalletMnemonic(), "wallet-test-password", {
      testOnlyKdf: { N: 1024 }, zone: oldZone, shares: {},
    });
    let saved = false;
    const settings = androidZoneSettings(() => vault, () => { saved = true; }, async () => newZone);
    settings.open(generateWalletMnemonic());
    await expect(settings.move(100)).rejects.toThrow(/not available/);
    expect(saved).toBe(false);
  });
});
