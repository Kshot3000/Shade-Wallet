import type { DecodedAddress, WalletAddresses } from "../address-codec.js";
import type { WalletBalances } from "../balances.js";
import type { DerivedSeeds, DeriveOptions } from "../derive.js";
import type { WalletAction } from "../networks.js";
import type { PreviewActivityEntry } from "../preview-activity.js";
import type { PreviewSendOptions, PreviewSendResult } from "../preview-send.js";
import type { ShieldedPreviewSendResult } from "../preview-shielded-send.js";
import type { PreviewSyncOptions } from "../preview-sync.js";

/**
 * Supported and planned UTXO chains for Shade. Only Midnight is
 * implemented in this build. Cardano and Bitcoin are design stubs.
 */
export const CHAIN_IDS = ["midnight", "cardano", "bitcoin"] as const;
export type ChainId = (typeof CHAIN_IDS)[number];

/**
 * Per-chain adapter. Shared core (vault, lock, mnemonic) stays
 * chain-agnostic; each adapter owns derivation, addresses, balances,
 * send, activity, and the network gate for that chain.
 *
 * Midnight is the only implemented adapter. It delegates to the
 * existing Preview (testnet) functions with no behavior change.
 */
export type ChainAdapter = {
  readonly chainId: ChainId;
  readonly displayName: string;
  /** False for planned stubs that must not be used at runtime. */
  readonly implemented: boolean;
  /** BIP / CIP derivation path note for this chain. */
  readonly derivationPath: string;
  /**
   * Refuse gated or unimplemented networks and actions.
   * Midnight reuses `assertActionAllowed` — mainnet stays refused.
   */
  assertNetworkAllowed(networkId: string, action: WalletAction): void;
  /** Derive the chain's account material from a mnemonic. Never logs it. */
  deriveAccount(mnemonic: string, options?: DeriveOptions): Promise<DerivedSeeds>;
  encodeAddresses(seeds: DerivedSeeds, networkId: string): WalletAddresses;
  decodeAddress(
    encoded: string,
    options?: { expectedNetwork?: string; expectedKind?: "unshielded" | "shielded" | "dust" },
  ): DecodedAddress;
  syncBalances(mnemonic: string, options?: PreviewSyncOptions): Promise<WalletBalances>;
  sendUnshielded(
    mnemonic: string,
    destination: string,
    amount: bigint,
    options?: PreviewSendOptions,
  ): Promise<PreviewSendResult>;
  sendShielded(
    mnemonic: string,
    destination: string,
    amount: bigint,
    options?: PreviewSendOptions,
  ): Promise<ShieldedPreviewSendResult>;
  activityFromBalances(balances: WalletBalances): PreviewActivityEntry[];
};

/** Registry notes for planned chains. No implementation and no new packages. */
export type PlannedChainNote = {
  chainId: Exclude<ChainId, "midnight">;
  displayName: string;
  implemented: false;
  derivationPath: string;
  firstTestnet: string;
  note: string;
};
