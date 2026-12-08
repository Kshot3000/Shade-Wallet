import { describe, expect, it } from "vitest";
import {
  PRF_UNAVAILABLE_MESSAGE,
  decodeRecoveryCode,
  decryptVaultV2,
  enableWebAuthnPrfV2,
  encryptVaultV2,
  evaluatePrfShare,
  hasSecondFactor,
  requiredVaultShares,
  zoneSecretCandidates,
  type PrfProvider,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

const ZONE = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 150 };
const DEVICE = new Uint8Array(32).fill(11);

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

describe("WebAuthn PRF 2FA on a v2 vault (H13 slice 3)", () => {
  it("adds a passkey to a password-only v2 vault; the new share is then required", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      shares: {},
    });
    const enabled = await enableWebAuthnPrfV2(vault, TEST_PASSWORD, {}, mockPrf(), { testOnlyKdf: TEST_KDF });
    expect(requiredVaultShares(enabled.vault)).toEqual(["password", "passkey"]);
    expect(hasSecondFactor(enabled.vault)).toBe(true);
    expect(enabled.recoveryCode.startsWith("shade-rc1:")).toBe(true);
    expect(JSON.stringify(enabled.vault).includes(enabled.recoveryCode)).toBe(false);

    await expect(decryptVaultV2(enabled.vault, TEST_PASSWORD, {})).rejects.toThrow(/passkey or recovery code/i);
    const share = decodeRecoveryCode(enabled.recoveryCode);
    const opened = await decryptVaultV2(enabled.vault, TEST_PASSWORD, { passkey: share });
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    const prfShare = await evaluatePrfShare(enabled.vault, mockPrf());
    const viaPasskey = await decryptVaultV2(enabled.vault, TEST_PASSWORD, { passkey: prfShare });
    expect(viaPasskey.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("keeps the live zone + device shares, and gains the device-recovery wrap", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      shares: { device: DEVICE },
      zone: ZONE,
    });
    expect(vault.keySplit.deviceRecovery).toBeUndefined();
    const candidates = zoneSecretCandidates(ZONE, vault.keySplit.zoneGrid!);
    const enabled = await enableWebAuthnPrfV2(
      vault,
      TEST_PASSWORD,
      { zoneCandidates: candidates, device: DEVICE },
      mockPrf(),
      { testOnlyKdf: TEST_KDF },
    );
    expect(requiredVaultShares(enabled.vault)).toEqual(["password", "passkey", "zone", "device"]);
    expect(enabled.vault.keySplit.deviceRecovery).toBeDefined();

    const fresh = zoneSecretCandidates(ZONE, enabled.vault.keySplit.zoneGrid!);
    const share = decodeRecoveryCode(enabled.recoveryCode);
    const opened = await decryptVaultV2(enabled.vault, TEST_PASSWORD, {
      passkey: share,
      zoneCandidates: fresh,
      device: DEVICE,
    });
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect(opened.shadeZone).toEqual(ZONE);
  });

  it("refuses a no-PRF authenticator and refuses to enable twice", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      shares: {},
    });
    await expect(enableWebAuthnPrfV2(vault, TEST_PASSWORD, {}, unavailablePrf(), { testOnlyKdf: TEST_KDF })).rejects.toThrow(
      /does not support the WebAuthn PRF extension/,
    );
    const enabled = await enableWebAuthnPrfV2(vault, TEST_PASSWORD, {}, mockPrf(), { testOnlyKdf: TEST_KDF });
    const share = decodeRecoveryCode(enabled.recoveryCode);
    await expect(
      enableWebAuthnPrfV2(enabled.vault, TEST_PASSWORD, { passkey: share }, mockPrf(), { testOnlyKdf: TEST_KDF }),
    ).rejects.toThrow(/already enabled/i);
  });

  it("fails closed on a wrong password and leaves the original vault openable", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      shares: {},
    });
    await expect(
      enableWebAuthnPrfV2(vault, "wrong-password-123", {}, mockPrf(), { testOnlyKdf: TEST_KDF }),
    ).rejects.toThrow(/could not be opened/i);
    const opened = await decryptVaultV2(vault, TEST_PASSWORD, {});
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });
});
