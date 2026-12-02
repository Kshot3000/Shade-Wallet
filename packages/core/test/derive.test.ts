import { DustSecretKey } from "@midnightntwrk/ledger-v9";
import { DustAddress } from "@midnightntwrk/wallet-sdk-address-format";
import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { describe, expect, it } from "vitest";
import { encodeWalletAddresses } from "../src/address-codec.js";
import { deriveWalletSeeds, facadeStartMaterial, wipeDerivedSeeds } from "../src/derive.js";
import { mnemonicToMasterSeed, wipeBytes } from "../src/mnemonic.js";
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

  it("facade start material is exactly the derived role seeds, at any account / index", async () => {
    // Regression for the 2026-12-01 DUST root cause: facade.start()
    // re-keys the dust wallet from material.dust, so the material must
    // be the very seeds the facade factories were built with — not a
    // fresh WalletSeeds.fromMasterSeed(masterSeed) re-derivation.
    for (const options of [{}, { account: 1 }, { addressIndex: 2 }, { account: 1, addressIndex: 2 }]) {
      const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, options);
      const material = facadeStartMaterial(seeds);
      expect(material.shielded).toBe(seeds.shielded);
      expect(material.unshielded).toBe(seeds.unshielded);
      expect(material.dust).toBe(seeds.dust);
      // The dust identity the started facade will sync with must be the
      // address Shade derives and displays locally for the same seeds.
      const local = encodeWalletAddresses(seeds, "preview");
      const materialDustAddress = DustAddress.encodePublicKey(
        "preview",
        DustSecretKey.fromSeed(material.dust).publicKey,
      );
      expect(materialDustAddress).toBe(local.dust);
      wipeDerivedSeeds(seeds);
    }
  });

  it("the old start pattern (fromMasterSeed with no options) diverges off the default account / index", async () => {
    // Pins down WHY the pattern above is load-bearing: re-deriving the
    // start material from the master seed with no options silently
    // falls back to account 0 / index 0, so a facade built from
    // non-default derived seeds would sync a different dust key than
    // the one its factory — and its displayed address — used.
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, { account: 1, addressIndex: 2 });
    const masterSeed = await mnemonicToMasterSeed(TEST_ONLY_MNEMONIC_24, "");
    try {
      const naive = WalletSeeds.fromMasterSeed(masterSeed);
      expect(Buffer.from(naive.dust).equals(Buffer.from(seeds.dust))).toBe(false);
      const fixed = facadeStartMaterial(seeds);
      expect(Buffer.from(fixed.dust).equals(Buffer.from(seeds.dust))).toBe(true);
    } finally {
      wipeBytes(masterSeed);
      wipeDerivedSeeds(seeds);
    }
  });

  it("wipes exported seed buffers on request", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    wipeDerivedSeeds(seeds);
    expect(seeds.shielded.every((b) => b === 0)).toBe(true);
    expect(seeds.unshielded.every((b) => b === 0)).toBe(true);
    expect(seeds.dust.every((b) => b === 0)).toBe(true);
  });
});
