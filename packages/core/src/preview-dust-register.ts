import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { createKeystore } from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import { isNightCoin, nightCoinRegistration, type NightCoinLike } from "./dust-status.js";
import { deriveWalletSeeds, wipeDerivedSeeds } from "./derive.js";
import { MainnetGatedError, NetworkError, SendError } from "./errors.js";
import { mnemonicToMasterSeed, wipeBytes } from "./mnemonic.js";
import { buildPreviewSyncConfig, DEFAULT_PREVIEW_SYNC_TIMEOUT_MS } from "./preview-config.js";
import {
  assertPreviewSendAllowed,
  openFacade,
  registerDustIfNeeded,
  waitForSync,
  type PreviewSendOptions,
  type PreviewSendStatus,
} from "./preview-send.js";
import { waitForPreviewTransaction, type PreviewTransaction } from "./preview-tx.js";

export type DustRegistrationOutcome = "registered" | "already-registered" | "no-night";

export type PreviewDustRegistrationResult = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet" | "simulated";
  outcome: DustRegistrationOutcome;
  registeredNightCount: number;
  unregisteredNightCount: number;
  txId?: string;
  transaction?: PreviewTransaction;
};

export type NightRegistrationCounts = {
  registeredNightCount: number;
  unregisteredNightCount: number;
};

/** Count registered vs unregistered NIGHT coins from wallet coin shapes. */
export function countNightRegistration(coins: readonly NightCoinLike[]): NightRegistrationCounts {
  let registeredNightCount = 0;
  let unregisteredNightCount = 0;
  for (const coin of coins) {
    if (!isNightCoin(coin)) continue;
    if (nightCoinRegistration(coin) === true) registeredNightCount += 1;
    else if (nightCoinRegistration(coin) === false) unregisteredNightCount += 1;
  }
  return { registeredNightCount, unregisteredNightCount };
}

/** Outcome when no registration transaction is needed or submitted. */
export function noRegistrationOutcomeFor(
  counts: NightRegistrationCounts,
): Exclude<DustRegistrationOutcome, "registered"> {
  return counts.registeredNightCount > 0 ? "already-registered" : "no-night";
}

/**
 * Standalone DUST registration on Preview (testnet): register every
 * unregistered NIGHT UTxO for DUST generation without sending tNIGHT.
 * This is the Phase 2 registration action; the send flows register
 * implicitly when fees need it, but a user who only wants DUST to start
 * generating should not have to send first.
 *
 * Proving uses the local proof server on :6301 only. Mainnet is refused.
 * When nothing is unregistered the call is a read-only no-op and returns
 * outcome "already-registered" or "no-night" with no transaction.
 */
export async function registerPreviewDust(
  mnemonic: string,
  options: PreviewSendOptions = {},
): Promise<PreviewDustRegistrationResult> {
  assertPreviewSendAllowed();
  const config = buildPreviewSyncConfig({
    ...(options.proofServerUrl === undefined ? {} : { proofServerUrl: options.proofServerUrl }),
    ...(options.skipLedgerV8DustHistory === undefined
      ? {}
      : { skipLedgerV8DustHistory: options.skipLedgerV8DustHistory }),
  });
  const syncTimeoutMs = options.syncTimeoutMs ?? Math.max(DEFAULT_PREVIEW_SYNC_TIMEOUT_MS, 12 * 60 * 1000);
  const confirmTimeoutMs = options.confirmTimeoutMs ?? 180_000;
  const report = options.onStatus ?? (() => undefined);

  const masterSeed = await mnemonicToMasterSeed(mnemonic, options.passphrase ?? "");
  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
  let facade: Awaited<ReturnType<typeof openFacade>> | undefined;
  report("starting");
  try {
    facade = await openFacade(config, keystore, roleSeeds);
    await facade.start(WalletSeeds.fromMasterSeed(masterSeed));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);
    const counts = countNightRegistration([...state.unshielded.availableCoins]);
    if (counts.unregisteredNightCount === 0) {
      return {
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        outcome: noRegistrationOutcomeFor(counts),
        ...counts,
      };
    }
    let txId: string | undefined;
    try {
      txId = await registerDustIfNeeded(facade, keystore, state, report, confirmTimeoutMs);
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown error";
      throw new SendError(`Preview (testnet) DUST registration failed: ${message}`);
    }
    if (!txId) {
      // The synced state changed under us and nothing remained to register.
      return {
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        outcome: "already-registered",
        ...counts,
      };
    }
    const transaction = await waitForPreviewTransaction(txId, { timeoutMs: confirmTimeoutMs });
    return {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      outcome: "registered",
      ...counts,
      txId,
      transaction,
    };
  } catch (err) {
    if (err instanceof SendError || err instanceof NetworkError || err instanceof MainnetGatedError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SendError(`Preview (testnet) DUST registration failed: ${message}`);
  } finally {
    wipeBytes(masterSeed);
    wipeDerivedSeeds(roleSeeds);
    if (facade) {
      try {
        await facade.stop();
      } catch {
        // Stopping a half-started facade should not hide the registration error.
      }
    }
  }
}

export type SimulatedDustRegistrar = {
  kind: "simulated";
  register: (input: NightRegistrationCounts) => Promise<string | null>;
};

/**
 * Standalone DUST registration through a clearly labelled simulated
 * registrar. Unit tests use this so they do not start a proof server or
 * touch the indexer. `kind: "simulated"` results must never be shown as
 * a live registration.
 */
export async function registerPreviewDustSimulated(
  counts: NightRegistrationCounts,
  registrar: SimulatedDustRegistrar,
): Promise<PreviewDustRegistrationResult> {
  if (registrar.kind !== "simulated") {
    throw new SendError("This helper only accepts a clearly labelled simulated registrar.");
  }
  assertPreviewSendAllowed();
  if (counts.unregisteredNightCount === 0) {
    return {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "simulated",
      outcome: noRegistrationOutcomeFor(counts),
      ...counts,
    };
  }
  const txId = await registrar.register(counts);
  if (!txId) {
    throw new SendError("The simulated registrar did not return a transaction id.");
  }
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "simulated",
    outcome: "registered",
    ...counts,
    txId,
  };
}

export type { PreviewSendStatus };
export type { NightCoinLike };
