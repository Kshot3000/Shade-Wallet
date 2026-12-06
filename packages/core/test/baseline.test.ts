import { describe, expect, it } from "vitest";
import {
  PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
  PRF_UNAVAILABLE_MESSAGE,
  SHADE_ZONE_REQUIRED_MESSAGE,
  baselineStatus,
  decodeRecoveryCode,
  decryptShadeZone,
  decryptVault,
  encryptBaselineVault,
  encryptVault,
  attachShadeZone,
  readEncryptedShadeZone,
  type PrfProvider,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/** Made-up test coordinates. */
const ZONE = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };

function mockPrf(share = new Uint8Array(32).fill(7)): PrfProvider & { created: number } {
  const p = {
    created: 0,
    async create() {
      p.created += 1;
      return { credentialId: new Uint8Array([1, 2, 3, 4]), share: new Uint8Array(share) };
    },
    async evaluate() {
      return new Uint8Array(share);
    },
  };
  return p;
}

function failingPrf(message: string): PrfProvider & { created: number } {
  const p = {
    created: 0,
    async create(): Promise<{ credentialId: Uint8Array; share: Uint8Array }> {
      p.created += 1;
      throw new Error(message);
    },
    async evaluate(): Promise<Uint8Array> {
      throw new Error(message);
    },
  };
  return p;
}

const opts = { testOnlyKdf: TEST_KDF };

describe("required baseline vault (Shade Zone + password + passkey PRF)", () => {
  it("creates a vault with all three layers; password alone cannot decrypt it", async () => {
    const prf = mockPrf();
    const { vault, recoveryCode } = await encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf }, opts);
    expect(prf.created).toBe(1);
    expect(baselineStatus(vault)).toEqual({ complete: true, shadeZone: true, password: true, passkey: true, missing: [] });
    expect(vault.secondFactor?.kind).toBe("webauthn-prf");
    await expect(decryptVault(vault, TEST_PASSWORD)).rejects.toThrow();
    const share = decodeRecoveryCode(recoveryCode);
    const payload = await decryptVault(vault, TEST_PASSWORD, { secondFactorShare: share });
    expect(payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    await expect(decryptVault(vault, "wrong-password-1", { secondFactorShare: share })).rejects.toThrow();
    const zone = await decryptShadeZone(readEncryptedShadeZone(vault)!);
    expect(zone).toEqual(ZONE);
    const json = JSON.stringify(vault);
    expect(json.includes(recoveryCode)).toBe(false);
    expect(json.includes(String(ZONE.latitude))).toBe(false);
  });

  it("refuses without a Shade Zone before any passkey prompt", async () => {
    const prf = mockPrf();
    await expect(
      encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: undefined, prf }, opts),
    ).rejects.toThrow(SHADE_ZONE_REQUIRED_MESSAGE);
    await expect(
      encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: { ...ZONE, radiusMeters: 5 }, prf }, opts),
    ).rejects.toThrow(/at least 50/);
    expect(prf.created).toBe(0);
  });

  it("refuses without a passkey provider: there is no password-only wallet", async () => {
    await expect(
      encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf: undefined }, opts),
    ).rejects.toThrow(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
  });

  it("refuses a bad password or phrase before the passkey prompt", async () => {
    const prf = mockPrf();
    await expect(encryptBaselineVault(TEST_ONLY_MNEMONIC_24, "short", { shadeZone: ZONE, prf }, opts)).rejects.toThrow(/at least 8/);
    await expect(encryptBaselineVault("abandon abandon", TEST_PASSWORD, { shadeZone: ZONE, prf }, opts)).rejects.toThrow();
    expect(prf.created).toBe(0);
  });

  it("an authenticator without PRF gets the plain 'cannot create a Shade wallet' message", async () => {
    const prf = failingPrf(PRF_UNAVAILABLE_MESSAGE);
    await expect(encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf }, opts)).rejects.toThrow(
      PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
    );
    expect(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE).toMatch(/cannot create a Shade wallet/);
    expect(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE).toMatch(/no TOTP/);
  });

  it("a short or empty PRF share is refused", async () => {
    const prf = mockPrf(new Uint8Array(16).fill(1));
    await expect(encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf }, opts)).rejects.toThrow(
      PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
    );
  });

  it("a cancelled passkey prompt keeps its own message (not mislabelled as no-PRF)", async () => {
    const prf = failingPrf("The passkey was not accepted (cancelled).");
    await expect(encryptBaselineVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf }, opts)).rejects.toThrow(
      /not accepted/,
    );
  });

  it("baselineStatus reports what an older vault is missing", async () => {
    const plain = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, opts);
    expect(baselineStatus(plain)).toMatchObject({ complete: false, missing: ["shade-zone", "passkey"] });
    const zoned = await attachShadeZone(plain, ZONE);
    expect(baselineStatus(zoned)).toMatchObject({ complete: false, shadeZone: true, passkey: false, missing: ["passkey"] });
  });
});
