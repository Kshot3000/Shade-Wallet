import { AdapterNotImplementedError, NetworkError } from "../errors.js";
import { midnightAdapter } from "./midnight.js";
import type { ChainAdapter, ChainId, PlannedChainNote } from "./types.js";
import { CHAIN_IDS } from "./types.js";

/**
 * Planned Cardano and Bitcoin adapters. Documented so the registry
 * can name them, but this build has no implementation and adds no
 * Cardano or Bitcoin packages.
 */
export const PLANNED_CHAIN_NOTES: readonly PlannedChainNote[] = [
  {
    chainId: "cardano",
    displayName: "Cardano",
    implemented: false,
    derivationPath: "m / 1852' / 1815' / account' / role / index",
    firstTestnet: "preprod",
    note: "Planned after Midnight. CIP-1852 derivation, CIP-30 connector, Koios on preprod. No adapter in this build; no Cardano dependency is added.",
  },
  {
    chainId: "bitcoin",
    displayName: "Bitcoin",
    implemented: false,
    derivationPath: "m / 84' / coin' / account' / 0 / index (coin type 1' on signet/testnet, 0' on mainnet)",
    firstTestnet: "signet",
    note: "Planned after Cardano preprod. BIP84 native SegWit, mempool.space/Esplora on signet. No adapter in this build; no Bitcoin dependency is added. Mainnet coin type 0' stays gated with every other mainnet path.",
  },
];

const implemented: Record<"midnight", ChainAdapter> = {
  midnight: midnightAdapter,
};

export function listChainIds(): readonly ChainId[] {
  return CHAIN_IDS;
}

export function isImplementedChain(id: string): id is "midnight" {
  return id === "midnight";
}

export function plannedChainNote(id: string): PlannedChainNote | undefined {
  return PLANNED_CHAIN_NOTES.find((note) => note.chainId === id);
}

/**
 * Return the implemented adapter for `midnight`.
 * Cardano and Bitcoin throw `AdapterNotImplementedError`.
 * Unknown ids throw `NetworkError`.
 */
export function getChainAdapter(id: string): ChainAdapter {
  if (id === "midnight") {
    return implemented.midnight;
  }
  if (id === "cardano" || id === "bitcoin") {
    throw new AdapterNotImplementedError(id);
  }
  throw new NetworkError(`Unknown chain: ${id}.`);
}
