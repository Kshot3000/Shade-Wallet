import { describe, expect, it } from "vitest";
import { deriveWalletSeeds, wipeDerivedSeeds } from "../src/derive.js";
import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

describe("HD derivation", () => {
  it("derives 32-byte role seeds deterministically from the test mnemonic", async () => {
    const a = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const b = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    expect(a.account).toBe(0);
    expect(a.addressIndex).toBe(0);
    expect(a.shielded).toHaveLength(32);
    expect(a.unshielded).toHaveLength(32);
    expect(a.dust).toHaveLength(32);
    expect(Buffer.from(a.shielded).equals(Buffer.from(b.shielded))).toBe(true);
    expect(Buffer.from(a.unshielded).equals(Buffer.from(b.unshielded))).toBe(true);
    expect(Buffer.from(a.dust).equals(Buffer.from(b.dust))).toBe(true);
    // The three roles must not collapse to the same key.
    expect(Buffer.from(a.shielded).equals(Buffer.from(a.unshielded))).toBe(false);
    expect(Buffer.from(a.shielded).equals(Buffer.from(a.dust))).toBe(false);
    expect(Buffer.from(a.unshielded).equals(Buffer.from(a.dust))).toBe(false);
  });

  it("changes seeds when the account, index, or passphrase changes", async () => {
    const base = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const account = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, { account: 1 });
    const index = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, { addressIndex: 1 });
    const pass = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, {
      passphrase: "test-only-passphrase",
    });
    expect(Buffer.from(base.unshielded).equals(Buffer.from(account.unshielded))).toBe(false);
    expect(Buffer.from(base.unshielded).equals(Buffer.from(index.unshielded))).toBe(false);
    expect(Buffer.from(base.unshielded).equals(Buffer.from(pass.unshielded))).toBe(false);
  });

  it("wipes exported seed buffers on request", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    wipeDerivedSeeds(seeds);
    expect(seeds.shielded.every((b) => b === 0)).toBe(true);
    expect(seeds.unshielded.every((b) => b === 0)).toBe(true);
    expect(seeds.dust.every((b) => b === 0)).toBe(true);
  });
});
