import { describe, expect, it } from "vitest";
import { decodeAddress, encodeWalletAddresses } from "../src/address-codec.js";
import { parseAddressPrefix } from "../src/addresses.js";
import { deriveWalletSeeds } from "../src/derive.js";
import { generateWalletMnemonic } from "../src/mnemonic.js";
import { MainnetGatedError, NetworkError, SendError } from "../src/errors.js";
import { assertPreviewUnshieldedAddress } from "../src/preview-send.js";
import { assertPreviewShieldedAddress } from "../src/preview-shielded-send.js";
import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

/**
 * GROK-SHADE-37 — clipboard + address-poisoning cases from
 * docs/THREAT_MODEL.md ("Clipboard and address poisoning").
 * Offline only: addresses are derived from the official BIP39 test
 * vector in helpers.ts or from a mnemonic generated in-test by
 * core's own generator — never a funded wallet, and nothing
 * touches a network.
 */

describe("address poisoning — cross-network pasted recipients are refused before signing", () => {
  it("refuses preprod, undeployed, and mainnet recipients on both send channels", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    for (const networkId of ["preprod", "undeployed", "mainnet"] as const) {
      const addresses = encodeWalletAddresses(seeds, networkId);
      const expectedError = networkId === "mainnet" ? MainnetGatedError : SendError;
      expect(() => assertPreviewUnshieldedAddress(addresses.unshielded), networkId).toThrow(
        expectedError,
      );
      expect(() => assertPreviewShieldedAddress(addresses.shielded), networkId).toThrow(
        expectedError,
      );
      // A DUST address is never a payment recipient, on any network
      // (on mainnet the mainnet gate fires first, as designed).
      expect(() => assertPreviewUnshieldedAddress(addresses.dust), networkId).toThrow(expectedError);
      expect(() => assertPreviewShieldedAddress(addresses.dust), networkId).toThrow(expectedError);
    }
  });

  it("refuses a Preview address of the wrong kind on each channel", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const preview = encodeWalletAddresses(seeds, "preview");
    expect(() => assertPreviewUnshieldedAddress(preview.shielded)).toThrow(SendError);
    expect(() => assertPreviewShieldedAddress(preview.unshielded)).toThrow(SendError);
    expect(() => assertPreviewUnshieldedAddress(preview.dust)).toThrow(SendError);
    expect(() => assertPreviewShieldedAddress(preview.dust)).toThrow(SendError);
  });

  it("refuses a look-alike string whose middle was swapped (checksum fails closed)", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const real = encodeWalletAddresses(seeds, "preview").unshielded;
    // Same prefix and suffix as the real address, different middle —
    // the classic clipboard-poisoning shape. It is not a valid
    // Bech32m string, so decoding (and therefore sending) refuses it.
    const middle = real.slice(20, 30) === "aaaaaaaaaa" ? "bbbbbbbbbb" : "aaaaaaaaaa";
    const lookAlike = real.slice(0, 20) + middle + real.slice(30);
    expect(lookAlike.startsWith(real.slice(0, 20))).toBe(true);
    expect(lookAlike.endsWith(real.slice(-10))).toBe(true);
    expect(lookAlike).not.toBe(real);
    expect(() => decodeAddress(lookAlike)).toThrow(NetworkError);
    expect(() => assertPreviewUnshieldedAddress(lookAlike)).toThrow(NetworkError);
  });
});

describe("address poisoning — the display string is the full address with its network prefix", () => {
  it("decoding returns the complete encoded string and the network-naming prefix", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const preview = encodeWalletAddresses(seeds, "preview");
    // The send paths return exactly the string the confirmation
    // screen shows: the whole address, never a truncation.
    expect(assertPreviewUnshieldedAddress(preview.unshielded)).toBe(preview.unshielded);
    expect(assertPreviewShieldedAddress(preview.shielded)).toBe(preview.shielded);
    expect(decodeAddress(preview.unshielded).prefix).toBe("mn_addr_preview");
    expect(decodeAddress(preview.shielded).prefix).toBe("mn_shield-addr_preview");
    expect(decodeAddress(preview.dust).prefix).toBe("mn_dust_preview");
    expect(parseAddressPrefix(preview.unshielded).networkId).toBe("preview");
  });

  it("two different wallets share the network prefix but differ in the middle — only the full string tells them apart", async () => {
    const a = encodeWalletAddresses(await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24), "preview");
    const b = encodeWalletAddresses(await deriveWalletSeeds(generateWalletMnemonic()), "preview");
    expect(a.unshielded).not.toBe(b.unshielded);
    expect(a.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(b.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    // Both addresses remain individually acceptable to the send path
    // and come back complete — a prefix/suffix-only display could
    // not distinguish wallets in general, so Shade shows all of it.
    expect(assertPreviewUnshieldedAddress(a.unshielded)).toBe(a.unshielded);
    expect(assertPreviewUnshieldedAddress(b.unshielded)).toBe(b.unshielded);
    expect(decodeAddress(a.unshielded).encoded).toBe(a.unshielded);
    expect(decodeAddress(b.unshielded).encoded).toBe(b.unshielded);
  });
});
