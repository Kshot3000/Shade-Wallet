import { describe, expect, it } from "vitest";
import {
  decodeAddress,
  encodeConnectorAddresses,
  encodeWalletAddresses,
} from "../src/address-codec.js";
import { deriveWalletSeeds } from "../src/derive.js";
import { NetworkError } from "../src/errors.js";
import { importWallet, unlockWallet } from "../src/session.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/**
 * Bech32m addresses derived offline from the public BIP39 24-word
 * all-zero test vector, via ledger-v9 1.0.2 and
 * wallet-sdk-address-format 4.0.1. Test-only — not a funded wallet.
 */
const EXPECTED = {
  preview: {
    unshielded:
      "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2",
    shielded:
      "mn_shield-addr_preview1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2cy9mucu",
    dust: "mn_dust_preview1wwd54rhuw4nqajtn34qjslfk0hdc6jlspdkqvvlmmjrsuckpzurpwp4004g",
  },
  mainnet: {
    unshielded: "mn_addr19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpqunjqeq",
    shielded:
      "mn_shield-addr1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2ckxvxuk",
    dust: "mn_dust1wwd54rhuw4nqajtn34qjslfk0hdc6jlspdkqvvlmmjrsuckpzurpw59t5tw",
  },
} as const;

describe("official Bech32m address codec", () => {
  it("encodes deterministic Preview (testnet) addresses from the test-vector mnemonic", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const addresses = encodeWalletAddresses(seeds, "preview");
    expect(addresses).toEqual({ networkId: "preview", ...EXPECTED.preview });
    expect(addresses.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(addresses.shielded.startsWith("mn_shield-addr_preview1")).toBe(true);
    expect(addresses.dust.startsWith("mn_dust_preview1")).toBe(true);
  });

  it("uses bare mainnet prefixes offline (not a live mainnet action)", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const addresses = encodeWalletAddresses(seeds, "mainnet");
    expect(addresses.unshielded).toBe(EXPECTED.mainnet.unshielded);
    expect(addresses.shielded).toBe(EXPECTED.mainnet.shielded);
    expect(addresses.dust).toBe(EXPECTED.mainnet.dust);
    expect(addresses.unshielded.startsWith("mn_addr1")).toBe(true);
    expect(addresses.unshielded.startsWith("mn_addr_mainnet")).toBe(false);
  });

  it("round-trips encode and decode, and rejects a bad checksum or mixed network", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const addresses = encodeWalletAddresses(seeds, "preview");

    expect(decodeAddress(addresses.unshielded)).toEqual({
      encoded: addresses.unshielded,
      kind: "unshielded",
      networkId: "preview",
      prefix: "mn_addr_preview",
    });
    expect(decodeAddress(addresses.shielded).kind).toBe("shielded");
    expect(decodeAddress(addresses.dust, { expectedNetwork: "preview", expectedKind: "dust" }).networkId).toBe(
      "preview",
    );
    expect(decodeAddress(EXPECTED.mainnet.unshielded).networkId).toBe("mainnet");

    const tweaked = addresses.unshielded.slice(0, -1) + (addresses.unshielded.endsWith("2") ? "3" : "2");
    expect(() => decodeAddress(tweaked)).toThrow(NetworkError);
    expect(() => decodeAddress(addresses.unshielded, { expectedNetwork: "preprod" })).toThrow(
      /not preprod/i,
    );
    expect(() => encodeWalletAddresses(seeds, "simulated")).toThrow(/not a chain/i);

    const connector = encodeConnectorAddresses(seeds, "preview");
    expect(connector.unshielded).toBe(EXPECTED.preview.unshielded);
    expect(connector.shieldedCoinPublicKey.startsWith("mn_")).toBe(true);
    expect(connector.shieldedEncryptionPublicKey.startsWith("mn_")).toBe(true);
    expect(connector.shieldedCoinPublicKey).not.toBe(connector.shielded);
    expect(connector.shieldedEncryptionPublicKey).not.toBe(connector.shielded);
  });

  it("exposes Preview addresses on an unlocked session and refuses Simulated", async () => {
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    const session = await unlockWallet(vault, TEST_PASSWORD, { networkId: "preview" });
    expect(session.addresses()).toEqual({ networkId: "preview", ...EXPECTED.preview });
    session.switchNetwork("simulated");
    expect(() => session.addresses()).toThrow(/not a chain/i);
    session.lock();
  });
});
