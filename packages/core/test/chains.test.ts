import { describe, expect, it } from "vitest";
import { encodeWalletAddresses } from "../src/address-codec.js";
import {
  AdapterNotImplementedError,
  MainnetGatedError,
  NetworkError,
} from "../src/errors.js";
import { deriveWalletSeeds } from "../src/derive.js";
import {
  CHAIN_IDS,
  getChainAdapter,
  isImplementedChain,
  listChainIds,
  midnightAdapter,
  plannedChainNote,
} from "../src/index.js";
import type { WalletBalances } from "../src/balances.js";
import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

describe("chain adapter registry", () => {
  it("lists midnight, cardano, and bitcoin, with only midnight implemented", () => {
    expect([...listChainIds()]).toEqual(["midnight", "cardano", "bitcoin"]);
    expect(CHAIN_IDS).toEqual(["midnight", "cardano", "bitcoin"]);
    expect(isImplementedChain("midnight")).toBe(true);
    expect(isImplementedChain("cardano")).toBe(false);
    expect(isImplementedChain("bitcoin")).toBe(false);
    expect(isImplementedChain("solana")).toBe(false);
  });

  it("returns the Midnight adapter and keeps it marked implemented", () => {
    const adapter = getChainAdapter("midnight");
    expect(adapter).toBe(midnightAdapter);
    expect(adapter.chainId).toBe("midnight");
    expect(adapter.displayName).toBe("Midnight");
    expect(adapter.implemented).toBe(true);
    expect(adapter.derivationPath).toContain("2400'");
  });

  it("refuses Cardano and Bitcoin with a planned-only error and a registry note", () => {
    for (const id of ["cardano", "bitcoin"] as const) {
      const note = plannedChainNote(id);
      expect(note?.implemented).toBe(false);
      expect(note?.firstTestnet).toBe(id === "cardano" ? "preprod" : "signet");
      expect(() => getChainAdapter(id)).toThrow(AdapterNotImplementedError);
      try {
        getChainAdapter(id);
      } catch (err) {
        expect(err).toBeInstanceOf(AdapterNotImplementedError);
        const adapterErr = err as AdapterNotImplementedError;
        expect(adapterErr.chainId).toBe(id);
        expect(adapterErr.code).toBe("adapter-not-implemented");
        expect(adapterErr.message).toMatch(/planned \(design only\)/);
        expect(adapterErr.message).not.toMatch(/implemented in this build as a live wallet/i);
      }
    }
    expect(plannedChainNote("midnight")).toBeUndefined();
  });

  it("rejects unknown chain ids", () => {
    expect(() => getChainAdapter("solana")).toThrow(NetworkError);
    expect(() => getChainAdapter("solana")).toThrow(/Unknown chain: solana/);
  });
});

describe("Midnight adapter (zero behavior change)", () => {
  it("reuses assertActionAllowed: Preview is open, mainnet stays gated, simulated is offline", () => {
    expect(() => midnightAdapter.assertNetworkAllowed("preview", "sync")).not.toThrow();
    expect(() => midnightAdapter.assertNetworkAllowed("preview", "sign")).not.toThrow();
    expect(() => midnightAdapter.assertNetworkAllowed("preview", "broadcast")).not.toThrow();
    expect(() => midnightAdapter.assertNetworkAllowed("mainnet", "view-catalog")).not.toThrow();
    expect(() => midnightAdapter.assertNetworkAllowed("mainnet", "sync")).toThrow(MainnetGatedError);
    expect(() => midnightAdapter.assertNetworkAllowed("mainnet", "sign")).toThrow(MainnetGatedError);
    expect(() => midnightAdapter.assertNetworkAllowed("mainnet", "broadcast")).toThrow(
      MainnetGatedError,
    );
    expect(() => midnightAdapter.assertNetworkAllowed("simulated", "sync")).toThrow(NetworkError);
    expect(() => midnightAdapter.assertNetworkAllowed("not-a-network", "sync")).toThrow(
      /Unknown Midnight network/,
    );
  });

  it("derives the same account material as deriveWalletSeeds", async () => {
    const direct = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24, { account: 0, addressIndex: 0 });
    const viaAdapter = await midnightAdapter.deriveAccount(TEST_ONLY_MNEMONIC_24, {
      account: 0,
      addressIndex: 0,
    });
    expect(viaAdapter.account).toBe(direct.account);
    expect(viaAdapter.addressIndex).toBe(direct.addressIndex);
    expect(Buffer.from(viaAdapter.unshielded).equals(Buffer.from(direct.unshielded))).toBe(true);
    expect(Buffer.from(viaAdapter.shielded).equals(Buffer.from(direct.shielded))).toBe(true);
    expect(Buffer.from(viaAdapter.dust).equals(Buffer.from(direct.dust))).toBe(true);
  });

  it("encodes Preview addresses identically and still refuses Simulated", async () => {
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const direct = encodeWalletAddresses(seeds, "preview");
    const viaAdapter = midnightAdapter.encodeAddresses(seeds, "preview");
    expect(viaAdapter).toEqual(direct);
    expect(viaAdapter.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(() => midnightAdapter.encodeAddresses(seeds, "simulated")).toThrow(NetworkError);
    const decoded = midnightAdapter.decodeAddress(viaAdapter.unshielded, {
      expectedNetwork: "preview",
      expectedKind: "unshielded",
    });
    expect(decoded.networkId).toBe("preview");
    expect(decoded.kind).toBe("unshielded");
    expect(decoded.encoded).toBe(viaAdapter.unshielded);
    expect(() =>
      midnightAdapter.decodeAddress(viaAdapter.unshielded, { expectedNetwork: "simulated" }),
    ).toThrow(/not a Midnight network/);
  });

  it("returns activity already present on a WalletBalances object", () => {
    const balances = {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      source: "preview-indexer",
      synced: true,
      asOf: "2026-12-05T20:00:00.000Z",
      unshielded: { tokens: [] },
      shielded: { tokens: [] },
      dust: {
        amount: "0",
        coinCount: 0,
        registration: "no-night",
        registeredNightCount: 0,
        unregisteredNightCount: 0,
        generation: null,
      },
      progress: { unshielded: null, shielded: null, dust: null },
      activity: [
        {
          networkId: "preview",
          networkLabel: "Preview (testnet)",
          kind: "testnet",
          hash: "aa",
          identifiers: ["aa"],
          status: "finalized",
          lifecycle: "finalized",
          timestamp: null,
          blockHeight: 1,
          blockHash: null,
          fees: null,
          unshieldedCreated: null,
          unshieldedSpent: null,
        },
      ],
    } as WalletBalances;
    expect(midnightAdapter.activityFromBalances(balances)).toEqual(balances.activity);
    expect(midnightAdapter.activityFromBalances(balances)[0]?.kind).toBe("testnet");
  });
});
