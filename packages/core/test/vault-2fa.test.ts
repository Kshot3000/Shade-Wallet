import { describe, expect, it } from "vitest";
import {
  PRF_UNAVAILABLE_MESSAGE,
  attachShadeZone,
  decodeRecoveryCode,
  decryptVault,
  encodeRecoveryCode,
  enableWebAuthnPrf,
  encryptVault,
  evaluatePrfShare,
  hasSecondFactor,
  type PrfProvider,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

function mockPrf(share = new Uint8Array(32).fill(7), credentialId = new Uint8Array([1, 2, 3, 4])): PrfProvider {
  return {
    async create() {
      return { credentialId, share: new Uint8Array(share) };
    },
    async evaluate() {
      return new Uint8Array(share);
    },
  };
}

function unavailablePrf(): PrfProvider {
  return {
    async create() {
      throw new Error(PRF_UNAVAILABLE_MESSAGE);
    },
    async evaluate() {
      throw new Error(PRF_UNAVAILABLE_MESSAGE);
    },
  };
}

describe("WebAuthn PRF 2FA", () => {
  it("leaves password-only vaults on the existing decrypt path", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    expect(hasSecondFactor(vault)).toBe(false);
    const opened = await decryptVault(vault, TEST_PASSWORD);
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("re-encrypts with a PRF share, requires that share, and accepts the one-time recovery code", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const enabled = await enableWebAuthnPrf(vault, TEST_PASSWORD, mockPrf(), { testOnlyKdf: TEST_KDF });
    expect(hasSecondFactor(enabled.vault)).toBe(true);
    expect(enabled.recoveryCode.startsWith("shade-rc1:")).toBe(true);
    expect(JSON.stringify(enabled.vault).includes(enabled.recoveryCode)).toBe(false);
    expect(JSON.stringify(enabled.vault).includes(TEST_ONLY_MNEMONIC_24)).toBe(false);

    await expect(decryptVault(enabled.vault, TEST_PASSWORD)).rejects.toThrow(/passkey or recovery code/i);
    await expect(
      decryptVault(enabled.vault, TEST_PASSWORD, { secondFactorShare: new Uint8Array(32).fill(9) }),
    ).rejects.toThrow(/could not be opened/i);

    const share = decodeRecoveryCode(enabled.recoveryCode);
    const opened = await decryptVault(enabled.vault, TEST_PASSWORD, { secondFactorShare: share });
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);

    const prfShare = await evaluatePrfShare(enabled.vault, mockPrf());
    const viaPasskey = await decryptVault(enabled.vault, TEST_PASSWORD, { secondFactorShare: prfShare });
    expect(viaPasskey.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("refuses to enable 2FA when the authenticator has no PRF, and does not mention TOTP as a fallback", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    await expect(enableWebAuthnPrf(vault, TEST_PASSWORD, unavailablePrf(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(
      /does not support the WebAuthn PRF extension/,
    );
    await expect(enableWebAuthnPrf(vault, TEST_PASSWORD, unavailablePrf(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(
      /does not offer TOTP/,
    );
    const still = await decryptVault(vault, TEST_PASSWORD);
    expect(still.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect(hasSecondFactor(vault)).toBe(false);
  });

  it("keeps an attached Shade Zone when enabling 2FA", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const zoned = await attachShadeZone(vault, { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 });
    const enabled = await enableWebAuthnPrf(zoned, TEST_PASSWORD, mockPrf(), { testOnlyKdf: TEST_KDF });
    expect(enabled.vault.shadeZone).toEqual(zoned.shadeZone);
    const share = decodeRecoveryCode(enabled.recoveryCode);
    const opened = await decryptVault(enabled.vault, TEST_PASSWORD, { secondFactorShare: share });
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("rejects a malformed recovery code", () => {
    expect(() => decodeRecoveryCode("not-a-code")).toThrow(/not valid/i);
    const share = new Uint8Array(32).fill(3);
    expect(decodeRecoveryCode(encodeRecoveryCode(share))).toEqual(share);
  });
});
