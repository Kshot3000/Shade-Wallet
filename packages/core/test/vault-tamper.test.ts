import { describe, expect, it } from "vitest";
import {
  decryptVault,
  decryptVaultAny,
  decryptVaultV2,
  deriveZoneSecret,
  encryptVault,
  encryptVaultV2,
  isEncryptedVault,
  isEncryptedVaultAny,
  reenrollDeviceShare,
  zoneSecretCandidates,
  type EncryptedVaultV1,
  type EncryptedVaultV2,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/**
 * GROK-SHADE-40 — vault tamper-evidence.
 *
 * A stored vault blob is attacker-controlled input (a copied file, a
 * synced backup, a malicious extension-storage write). Every tamper
 * below must be REFUSED on unlock: never silently opened, never opened
 * with weaker parameters. All failures must carry the same generic
 * message as a wrong password, so the error cannot be used as an
 * oracle for which check failed (docs/THREAT_MODEL.md, vault.ts).
 * Official BIP39 test vector only; no live network.
 */
const GENERIC = "Vault could not be opened.";

function flipB64(value: string, index = 0): string {
  const raw = Buffer.from(value, "base64");
  raw[index] = raw[index]! ^ 0xff;
  return raw.toString("base64");
}

function truncateB64(value: string, keepBytes: number): string {
  return Buffer.from(value, "base64").subarray(0, keepBytes).toString("base64");
}

async function errorMessage(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

const passkey = () => new Uint8Array(32).fill(7);
const device = () => new Uint8Array(32).fill(9);
const zone = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
const factor = { version: 1 as const, kind: "webauthn-prf" as const, credentialId: "AQID", prfSalt: "BAUG" };
const fullShares = () => ({ passkey: passkey(), zone: deriveZoneSecret(zone), device: device() });

function fullV2() {
  return encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    testOnlyKdf: TEST_KDF,
    shares: fullShares(),
    secondFactor: factor,
  });
}

describe("vault tamper-evidence — v1", () => {
  it("refuses a flipped ciphertext byte, a flipped nonce, and a flipped KDF salt", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const tampers: EncryptedVaultV1[] = [
      { ...vault, ciphertext: flipB64(vault.ciphertext) },
      { ...vault, ciphertext: flipB64(vault.ciphertext, Buffer.from(vault.ciphertext, "base64").length - 1) },
      { ...vault, nonce: flipB64(vault.nonce) },
      { ...vault, kdfParams: { ...vault.kdfParams, salt: flipB64(vault.kdfParams.salt) } },
    ];
    for (const tampered of tampers) {
      await expect(decryptVault(tampered, TEST_PASSWORD)).rejects.toThrow(GENERIC);
    }
  });

  it("refuses a truncated ciphertext and a truncated nonce", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    await expect(
      decryptVault({ ...vault, ciphertext: truncateB64(vault.ciphertext, 16) }, TEST_PASSWORD),
    ).rejects.toThrow(GENERIC);
    await expect(
      decryptVault({ ...vault, nonce: truncateB64(vault.nonce, 8) }, TEST_PASSWORD),
    ).rejects.toThrow(GENERIC);
    await expect(decryptVault({ ...vault, ciphertext: "" }, TEST_PASSWORD)).rejects.toThrow(GENERIC);
  });

  it("refuses an unknown version, a wrong kind, and unknown kdf / cipher labels", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const unknownVersion = { ...vault, version: 99 } as unknown as EncryptedVaultV1;
    expect(isEncryptedVault(unknownVersion)).toBe(false);
    await expect(decryptVault(unknownVersion, TEST_PASSWORD)).rejects.toThrow(GENERIC);
    await expect(
      decryptVault({ ...vault, kind: "other-vault" } as unknown as EncryptedVaultV1, TEST_PASSWORD),
    ).rejects.toThrow(GENERIC);
    await expect(
      decryptVault({ ...vault, kdf: "argon2id" } as unknown as EncryptedVaultV1, TEST_PASSWORD),
    ).rejects.toThrow(GENERIC);
    await expect(
      decryptVault({ ...vault, cipher: "aes-256-cbc" } as unknown as EncryptedVaultV1, TEST_PASSWORD),
    ).rejects.toThrow(GENERIC);
  });

  it("refuses a downgraded KDF: a production vault tampered below the pinned floor never opens", async () => {
    // Encrypted at the production parameters (N = 32768, no test KDF).
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    expect(vault.kdfParams.N).toBe(32_768);
    // Below MIN_SCRYPT_N (16384), at the decrypt-side trivial floor, a
    // non-power-of-two, and weakened r — each tamper changes the derived
    // key or fails parameter validation, so the GCM tag check refuses it.
    for (const kdfParams of [
      { ...vault.kdfParams, N: 8_192 },
      { ...vault.kdfParams, N: 1_024 },
      { ...vault.kdfParams, N: 1_000 },
      { ...vault.kdfParams, r: 4 },
      { ...vault.kdfParams, dkLen: 16 },
    ]) {
      await expect(decryptVault({ ...vault, kdfParams }, TEST_PASSWORD)).rejects.toThrow(GENERIC);
    }
  });

  it("refuses tampering inside the optional Shade Zone envelope stored beside the vault", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      secondFactorShare: passkey(),
      secondFactor: factor,
    });
    // A v1 vault whose second-factor metadata is stripped must not open
    // with the password alone under the two-factor key.
    const { secondFactor: _strippedFactor, ...stripped } = vault;
    await expect(decryptVault(stripped, TEST_PASSWORD)).rejects.toThrow(GENERIC);
  });

  it("gives a wrong password and a tampered blob the identical, non-oracle error", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const wrongPassword = await errorMessage(decryptVault(vault, "wrong-password"));
    const tampered = await errorMessage(
      decryptVault({ ...vault, ciphertext: flipB64(vault.ciphertext) }, TEST_PASSWORD),
    );
    const downgraded = await errorMessage(
      decryptVault({ ...vault, kdfParams: { ...vault.kdfParams, N: 1_000 } }, TEST_PASSWORD),
    );
    const unknownVersion = await errorMessage(
      decryptVault({ ...vault, version: 99 } as unknown as EncryptedVaultV1, TEST_PASSWORD),
    );
    expect(wrongPassword).toBe(GENERIC);
    expect(tampered).toBe(wrongPassword);
    expect(downgraded).toBe(wrongPassword);
    expect(unknownVersion).toBe(wrongPassword);
  });
});

describe("vault tamper-evidence — v2 share envelopes", () => {
  it("refuses a flipped ciphertext, nonce, KDF salt, and key-split salt", async () => {
    const vault = await fullV2();
    const tampers: EncryptedVaultV2[] = [
      { ...vault, ciphertext: flipB64(vault.ciphertext) },
      { ...vault, nonce: flipB64(vault.nonce) },
      { ...vault, kdfParams: { ...vault.kdfParams, salt: flipB64(vault.kdfParams.salt) } },
      { ...vault, keySplit: { ...vault.keySplit, salt: flipB64(vault.keySplit.salt) } },
    ];
    for (const tampered of tampers) {
      await expect(decryptVaultV2(tampered, TEST_PASSWORD, fullShares())).rejects.toThrow(GENERIC);
    }
  });

  it("refuses a truncated ciphertext and an unknown version", async () => {
    const vault = await fullV2();
    await expect(
      decryptVaultV2({ ...vault, ciphertext: truncateB64(vault.ciphertext, 16) }, TEST_PASSWORD, fullShares()),
    ).rejects.toThrow(GENERIC);
    const unknownVersion = { ...vault, version: 3 } as unknown as EncryptedVaultV2;
    expect(isEncryptedVaultAny(unknownVersion)).toBe(false);
    await expect(decryptVaultAny(unknownVersion, TEST_PASSWORD, fullShares())).rejects.toThrow(GENERIC);
  });

  it("refuses a downgraded KDF on a production-parameter v2 vault", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      shares: fullShares(),
      secondFactor: factor,
    });
    expect(vault.kdfParams.N).toBe(32_768);
    for (const kdfParams of [
      { ...vault.kdfParams, N: 8_192 },
      { ...vault.kdfParams, N: 1_000 },
      { ...vault.kdfParams, p: 2 },
    ]) {
      await expect(decryptVaultV2({ ...vault, kdfParams }, TEST_PASSWORD, fullShares())).rejects.toThrow(GENERIC);
    }
  });

  it("refuses a share list with a share added, reordered, or renamed", async () => {
    const vault = await fullV2();
    const reordered = {
      ...vault,
      keySplit: { ...vault.keySplit, shares: ["password", "zone", "passkey", "device"] as EncryptedVaultV2["keySplit"]["shares"] },
    };
    await expect(decryptVaultV2(reordered, TEST_PASSWORD, fullShares())).rejects.toThrow(GENERIC);
    const renamed = {
      ...vault,
      keySplit: { ...vault.keySplit, shares: ["password", "passkey", "zone", "zone"] as unknown as EncryptedVaultV2["keySplit"]["shares"] },
    };
    await expect(decryptVaultV2(renamed, TEST_PASSWORD, fullShares())).rejects.toThrow(GENERIC);
  });

  it("refuses a tampered device-recovery wrap when the wrap is used (lost-device re-enrol)", async () => {
    // Live-zone vault with passkey + zone + device: creation adds the
    // device-recovery wrap. The control re-enrol succeeds; the same
    // flow over a wrap with one flipped byte must refuse.
    const live = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
      zone,
      shares: { passkey: passkey(), device: device() },
      secondFactor: factor,
    });
    expect(live.keySplit.deviceRecovery).toBeDefined();
    const provider = {
      enroll: async () => ({
        share: new Uint8Array(32).fill(11),
        envelope: { version: 1 as const, iv: "aXY=", ciphertext: "b3BhcXVl" },
      }),
    };
    const shares = () => ({
      passkey: passkey(),
      zoneCandidates: zoneSecretCandidates(zone, live.keySplit.zoneGrid!),
    });
    const control = await reenrollDeviceShare(live, TEST_PASSWORD, shares(), provider, { testOnlyKdf: TEST_KDF });
    expect(control.payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);

    const wrap = live.keySplit.deviceRecovery!;
    const tampered: EncryptedVaultV2 = {
      ...live,
      keySplit: { ...live.keySplit, deviceRecovery: { ...wrap, ciphertext: flipB64(wrap.ciphertext) } },
    };
    await expect(
      reenrollDeviceShare(tampered, TEST_PASSWORD, shares(), provider, { testOnlyKdf: TEST_KDF }),
    ).rejects.toThrow(GENERIC);
    const tamperedNonce: EncryptedVaultV2 = {
      ...live,
      keySplit: { ...live.keySplit, deviceRecovery: { ...wrap, nonce: flipB64(wrap.nonce) } },
    };
    await expect(
      reenrollDeviceShare(tamperedNonce, TEST_PASSWORD, shares(), provider, { testOnlyKdf: TEST_KDF }),
    ).rejects.toThrow(GENERIC);
  });

  it("gives a wrong password and a tampered v2 blob the identical, non-oracle error", async () => {
    const vault = await fullV2();
    const wrongPassword = await errorMessage(decryptVaultV2(vault, "wrong-password", fullShares()));
    const tampered = await errorMessage(
      decryptVaultV2({ ...vault, ciphertext: flipB64(vault.ciphertext) }, TEST_PASSWORD, fullShares()),
    );
    const splitTampered = await errorMessage(
      decryptVaultV2(
        { ...vault, keySplit: { ...vault.keySplit, salt: flipB64(vault.keySplit.salt) } },
        TEST_PASSWORD,
        fullShares(),
      ),
    );
    expect(wrongPassword).toBe(GENERIC);
    expect(tampered).toBe(wrongPassword);
    expect(splitTampered).toBe(wrongPassword);
  });
});
