import { describe, expect, it } from "vitest";
import { decryptVault, encryptVault, isEncryptedVault } from "../src/vault.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

describe("vault", () => {
  it("round-trips a mnemonic and never stores it in plaintext", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    expect(isEncryptedVault(vault)).toBe(true);
    expect(vault.kdf).toBe("scrypt");
    expect(vault.cipher).toBe("aes-256-gcm");
    const dumped = JSON.stringify(vault);
    expect(dumped.includes("abandon")).toBe(false);
    expect(dumped.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);
    expect(dumped.toLowerCase().includes(TEST_PASSWORD.toLowerCase())).toBe(false);

    const opened = await decryptVault(vault, TEST_PASSWORD);
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect(opened.accountIndex).toBe(0);
  });

  it("rejects a wrong password and tampered ciphertext with the same error", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    await expect(decryptVault(vault, "wrong-password")).rejects.toThrow("Vault could not be opened.");
    const raw = Buffer.from(vault.ciphertext, "base64");
    raw[0] = raw[0]! ^ 0xff;
    const flipped = { ...vault, ciphertext: raw.toString("base64") };
    await expect(decryptVault(flipped, TEST_PASSWORD)).rejects.toThrow("Vault could not be opened.");
    await expect(decryptVault(vault, "wrong-password")).rejects.toThrow("Vault could not be opened.");
  });

  it("rejects a short password on encrypt", async () => {
    await expect(
      encryptVault(TEST_ONLY_MNEMONIC_24, "short", { testOnlyKdf: TEST_KDF }),
    ).rejects.toThrow(/at least 8/i);
  });

  it("opens a vault encrypted with the default scrypt parameters", async () => {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    expect(vault.kdfParams.N).toBe(32_768);
    const opened = await decryptVault(vault, TEST_PASSWORD);
    expect(opened.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });
});
