import {
  type DecodedAddress,
  type WalletAddresses,
  decodeAddress,
  encodeWalletAddresses,
} from "../address-codec.js";
import type { WalletBalances } from "../balances.js";
import { type DerivedSeeds, type DeriveOptions, deriveWalletSeeds } from "../derive.js";
import { NetworkError } from "../errors.js";
import {
  type ShadeNetworkId,
  type WalletAction,
  assertActionAllowed,
} from "../networks.js";
import type { PreviewActivityEntry } from "../preview-activity.js";
import type { PreviewSendOptions, PreviewSendResult } from "../preview-send.js";
import { sendUnshieldedPreview } from "../preview-send.js";
import type { ShieldedPreviewSendResult } from "../preview-shielded-send.js";
import { sendShieldedPreview } from "../preview-shielded-send.js";
import type { PreviewSyncOptions } from "../preview-sync.js";
import { syncPreviewBalances } from "../preview-sync.js";
import type { ChainAdapter } from "./types.js";

const MIDNIGHT_NETWORKS = new Set<ShadeNetworkId>([
  "undeployed",
  "preview",
  "preprod",
  "mainnet",
  "simulated",
]);

function asShadeNetwork(networkId: string): ShadeNetworkId {
  if (MIDNIGHT_NETWORKS.has(networkId as ShadeNetworkId)) {
    return networkId as ShadeNetworkId;
  }
  throw new NetworkError(`Unknown Midnight network: ${networkId}.`);
}

/**
 * Midnight adapter. Delegates to the existing Preview (testnet) core
 * with no behavior change: same derive path, same codecs, same
 * network gate (mainnet refused), same send and sync entry points.
 */
export const midnightAdapter: ChainAdapter = {
  chainId: "midnight",
  displayName: "Midnight",
  implemented: true,
  derivationPath: "m / 44' / 2400' / account' / role / index",

  assertNetworkAllowed(networkId: string, action: WalletAction): void {
    assertActionAllowed(asShadeNetwork(networkId), action);
  },

  deriveAccount(mnemonic: string, options: DeriveOptions = {}): Promise<DerivedSeeds> {
    return deriveWalletSeeds(mnemonic, options);
  },

  encodeAddresses(seeds: DerivedSeeds, networkId: string): WalletAddresses {
    return encodeWalletAddresses(seeds, asShadeNetwork(networkId));
  },

  decodeAddress(
    encoded: string,
    options: { expectedNetwork?: string; expectedKind?: "unshielded" | "shielded" | "dust" } = {},
  ): DecodedAddress {
    const expectedNetwork = options.expectedNetwork
      ? asShadeNetwork(options.expectedNetwork)
      : undefined;
    if (expectedNetwork === "simulated") {
      throw new NetworkError(
        "Simulated (simulated) has no addresses: it is an offline test label, not a Midnight network.",
      );
    }
    return decodeAddress(encoded, {
      ...(expectedNetwork ? { expectedNetwork } : {}),
      ...(options.expectedKind ? { expectedKind: options.expectedKind } : {}),
    });
  },

  syncBalances(mnemonic: string, options: PreviewSyncOptions = {}): Promise<WalletBalances> {
    return syncPreviewBalances(mnemonic, options);
  },

  sendUnshielded(
    mnemonic: string,
    destination: string,
    amount: bigint,
    options: PreviewSendOptions = {},
  ): Promise<PreviewSendResult> {
    return sendUnshieldedPreview(mnemonic, destination, amount, options);
  },

  sendShielded(
    mnemonic: string,
    destination: string,
    amount: bigint,
    options: PreviewSendOptions = {},
  ): Promise<ShieldedPreviewSendResult> {
    return sendShieldedPreview(mnemonic, destination, amount, options);
  },

  activityFromBalances(balances: WalletBalances): PreviewActivityEntry[] {
    return balances.activity;
  },
};
