import { describe, expect, it } from "vitest";
import {
  MNEMONIC_WORD_COUNT,
  generateWalletMnemonic,
  isValidMnemonic,
  mnemonicToMasterSeed,
  normalizeMnemonic,
} from "../src/mnemonic.js";
import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

describe("mnemonic", () => {
  it("generates a 24-word English mnemonic that validates", () => {
    const phrase = generateWalletMnemonic();
    const { words } = normalizeMnemonic(phrase);
    expect(words).toHaveLength(MNEMONIC_WORD_COUNT);
    expect(isValidMnemonic(phrase)).toBe(true);
    expect(phrase.split(" ")).not.toContain("");
  });

  it("accepts the official all-zero 24-word BIP39 test vector", () => {
    const { phrase, words } = normalizeMnemonic(`  ${TEST_ONLY_MNEMONIC_24.toUpperCase()}  `);
    expect(words).toHaveLength(24);
    expect(phrase).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("rejects a checksum-invalid phrase and the wrong word count", () => {
    expect(isValidMnemonic("abandon abandon abandon")).toBe(false);
    const tweaked = TEST_ONLY_MNEMONIC_24.replace(/art$/, "about");
    expect(isValidMnemonic(tweaked)).toBe(false);
    expect(() => normalizeMnemonic("")).toThrow(/required/i);
  });

  it("derives a 64-byte master seed, and a passphrase changes it", async () => {
    const a = await mnemonicToMasterSeed(TEST_ONLY_MNEMONIC_24);
    const b = await mnemonicToMasterSeed(TEST_ONLY_MNEMONIC_24);
    const c = await mnemonicToMasterSeed(TEST_ONLY_MNEMONIC_24, "test-passphrase");
    expect(a).toHaveLength(64);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
  });
});
