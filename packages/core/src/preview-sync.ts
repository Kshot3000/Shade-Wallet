import { InMemoryTransactionHistoryStorage } from "@midnightntwrk/wallet-sdk-abstractions";
import { type DustKeysByEpoch, type DustWalletAPI, DustWallet } from "@midnightntwrk/wallet-sdk-dust-wallet";
import {
  type FacadeState,
  WalletEntrySchema,
  WalletFacade,
  mergeWalletEntries,
} from "@midnightntwrk/wallet-sdk-facade";
import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { type ShieldedKeysByEpoch, type ShieldedWalletAPI, ShieldedWallet } from "@midnightntwrk/wallet-sdk-shielded";
import {
  PublicKey,
  UnshieldedWallet,
  createKeystore,
} from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import {
  type NightCoinView,
  type WalletBalanceView,
  type WalletBalances,
  summarizeBalances,
} from "./balances.js";
import { NetworkError, SyncError } from "./errors.js";
import { deriveWalletSeeds, wipeDerivedSeeds } from "./derive.js";
import { mnemonicToMasterSeed, wipeBytes } from "./mnemonic.js";
import {
  DEFAULT_PREVIEW_SYNC_TIMEOUT_MS,
  buildPreviewSyncConfig,
  previewFacadeConfiguration,
} from "./preview-config.js";
import { retryTransientSync } from "./retry.js";

export { isTransientSyncFailure, retryTransientSync, type TransientRetryOptions } from "./retry.js";

/** Total facade attempts (first try + retries) for one sync call. */
export const DEFAULT_PREVIEW_SYNC_MAX_ATTEMPTS = 3;
/** Delay between facade attempts after a transient failure. */
export const DEFAULT_PREVIEW_SYNC_RETRY_DELAY_MS = 5_000;

export type PreviewSyncOptions = {
  /** Optional BIP39 passphrase. Never logged. */
  passphrase?: string;
  proofServerUrl?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  now?: Date;
  /** Official DustWallet skip of ledger-v8 dust history. Preview only. */
  skipLedgerV8DustHistory?: boolean;
  /**
   * Facade attempts after a transient connection failure (Preview
   * RPC WebSocket drops during start-up). Bounded by `timeoutMs`:
   * retries only happen while time remains in the overall budget.
   */
  maxAttempts?: number;
  /** Delay between facade attempts. */
  retryDelayMs?: number;
};

/**
 * Start WalletFacade 5.0.1 against the public Preview (testnet)
 * indexer and wait for an unshielded / shielded / DUST balance
 * snapshot. Always labelled testnet. Refuses mainnet. The proof
 * server URL is recorded as :6301 but is not contacted for this
 * read-only path.
 *
 * Callers must pass a test-only or user-owned mnemonic; this module
 * never generates or logs one.
 */
export async function syncPreviewBalances(
  mnemonic: string,
  options: PreviewSyncOptions = {},
): Promise<WalletBalances> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_PREVIEW_SYNC_TIMEOUT_MS;
  if (options.signal?.aborted) {
    throw new SyncError("Preview (testnet) sync was cancelled.");
  }
  // Fail fast on gate/config errors (wrong network, proof-server
  // port) before any attempt: those are decisions, not weather, and
  // the retry classifier would never retry them anyway.
  buildPreviewSyncConfig({
    ...(options.proofServerUrl === undefined ? {} : { proofServerUrl: options.proofServerUrl }),
    ...(options.skipLedgerV8DustHistory === undefined
      ? {}
      : { skipLedgerV8DustHistory: options.skipLedgerV8DustHistory }),
  });

  const retryDelayMs = options.retryDelayMs ?? DEFAULT_PREVIEW_SYNC_RETRY_DELAY_MS;
  const deadline = Date.now() + timeoutMs;
  return retryTransientSync(
    () =>
      syncPreviewBalancesOnce(mnemonic, {
        ...options,
        timeoutMs: Math.max(1, deadline - Date.now()),
      }),
    {
      maxAttempts: options.maxAttempts ?? DEFAULT_PREVIEW_SYNC_MAX_ATTEMPTS,
      delayMs: retryDelayMs,
      ...(options.signal ? { signal: options.signal } : {}),
      // Retries share the caller's overall time budget: never start
      // a delay that would end after the deadline.
      shouldRetry: () => Date.now() + retryDelayMs < deadline,
    },
  );
}

async function syncPreviewBalancesOnce(
  mnemonic: string,
  options: PreviewSyncOptions = {},
): Promise<WalletBalances> {
  const config = buildPreviewSyncConfig({
    ...(options.proofServerUrl === undefined ? {} : { proofServerUrl: options.proofServerUrl }),
    ...(options.skipLedgerV8DustHistory === undefined
      ? {}
      : { skipLedgerV8DustHistory: options.skipLedgerV8DustHistory }),
  });
  const timeoutMs = options.timeoutMs ?? DEFAULT_PREVIEW_SYNC_TIMEOUT_MS;
  if (options.signal?.aborted) {
    throw new SyncError("Preview (testnet) sync was cancelled.");
  }

  const masterSeed = await mnemonicToMasterSeed(mnemonic, options.passphrase ?? "");
  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  let facade: WalletFacade | undefined;
  const started = Date.now();

  try {
    const txHistoryStorage = new InMemoryTransactionHistoryStorage(
      WalletEntrySchema,
      mergeWalletEntries,
    );
    const configuration = previewFacadeConfiguration(config, txHistoryStorage);

    const unshieldedKeystore = createKeystore(
      { kind: "schnorr", secret: roleSeeds.unshielded },
      config.networkId,
    );
    const unshieldedPublicKey = PublicKey.fromKeyStore(unshieldedKeystore);

    // Shielded/dust wallets are built from the wallet's seeds, never
    // `startEmpty` — see the `openFacade` note in preview-send.ts for the
    // measured placeholder-address defect that rule comes from.
    facade = await WalletFacade.init({
      configuration,
      shielded: async (resolved) => {
        const Wallet = ShieldedWallet(resolved);
        return (await Wallet.startWithSeed(roleSeeds.shielded)) as unknown as ShieldedWalletAPI<ShieldedKeysByEpoch>;
      },
      unshielded: (resolved) => {
        const Wallet = UnshieldedWallet(resolved);
        return Wallet.startWithPublicKey(unshieldedPublicKey);
      },
      dust: async (resolved) => {
        const Wallet = DustWallet(resolved);
        return (await Wallet.startWithSeed(roleSeeds.dust)) as unknown as DustWalletAPI<DustKeysByEpoch>;
      },
    });

    let lastUnshielded: (WalletBalanceView & { availableCoins?: readonly NightCoinView[] }) | undefined;
    let lastShielded: WalletBalanceView | undefined;
    let lastDust:
      | { balance: (now: Date) => bigint; totalCoins?: readonly unknown[]; progress?: WalletBalanceView["progress"] }
      | undefined;

    const unsubU = facade.unshielded.state.subscribe((state) => {
      lastUnshielded = {
        balances: state.balances,
        progress: state.progress,
        availableCoins: [...state.availableCoins],
      };
    });
    const unsubS = facade.shielded.state.subscribe((state) => {
      lastShielded = { balances: state.balances, progress: state.progress };
    });
    const unsubD = facade.dust.state.subscribe((state) => {
      lastDust = {
        balance: (now) => state.balance(now),
        totalCoins: state.totalCoins,
        progress: state.progress,
      };
    });

    try {
      await facade.start(WalletSeeds.fromMasterSeed(masterSeed));
      const state = await withTimeout(
        facade.waitForSyncedState(),
        timeoutMs,
        options.signal,
        () =>
          new SyncError(
            `Preview (testnet) sync timed out after ${timeoutMs}ms before the facade reported isSynced.`,
          ),
      );
      const history = await facade.getAllFromTxHistory();
      return summarizeFromFacade(state, options.now ?? new Date(), history);
    } catch (err) {
      if (isSyncTimeout(err) && (lastUnshielded || lastShielded || lastDust)) {
        return summarizeBalances(
          {
            isSynced: false,
            ...(lastUnshielded ? { unshielded: lastUnshielded } : {}),
            ...(lastShielded ? { shielded: lastShielded } : {}),
            ...(lastDust
              ? {
                  dust: {
                    balance: lastDust.balance,
                    totalCoins: lastDust.totalCoins ?? [],
                    progress: lastDust.progress ?? null,
                  },
                }
              : {}),
          },
          { now: options.now ?? new Date() },
        );
      }
      if (isSyncTimeout(err)) {
        throw new SyncError(
          `Preview (testnet) sync timed out after ${Date.now() - started}ms with no wallet state yet.`,
        );
      }
      throw err;
    } finally {
      unsubU.unsubscribe();
      unsubS.unsubscribe();
      unsubD.unsubscribe();
    }
  } catch (err) {
    if (err instanceof SyncError || err instanceof NetworkError) throw err;
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SyncError(`Preview (testnet) sync failed: ${message}`);
  } finally {
    wipeBytes(masterSeed);
    wipeDerivedSeeds(roleSeeds);
    if (facade) {
      try {
        await facade.stop();
      } catch {
        // Stopping a half-started facade should not hide the sync error.
      }
    }
  }
}

function summarizeFromFacade(
  state: FacadeState,
  now: Date,
  historyEntries: readonly import("./preview-activity.js").WalletHistoryEntryLike[] = [],
): WalletBalances {
  return summarizeBalances(
    {
      isSynced: state.isSynced,
      unshielded: {
        balances: state.unshielded.balances,
        progress: state.unshielded.progress,
        availableCoins: [...state.unshielded.availableCoins],
      },
      shielded: { balances: state.shielded.balances, progress: state.shielded.progress },
      dust: {
        balance: (when) => state.dust.balance(when),
        totalCoins: state.dust.totalCoins,
        progress: state.dust.progress,
      },
      estimateDustGeneration: (coins, when) =>
        state.dust.estimateDustGeneration(coins, when).map((row) => ({
          dust: {
            generatedNow: row.dust.generatedNow,
            maxCap: row.dust.maxCap,
            rate: row.dust.rate,
            maxCapReachedAt: row.dust.maxCapReachedAt,
            ...(row.dust.dtime === undefined ? {} : { dtime: row.dust.dtime }),
          },
        })),
      historyEntries,
    },
    { now },
  );
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  onTimeout: () => SyncError,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new SyncError("Preview (testnet) sync was cancelled."));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    promise.then(
      (value) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

function isSyncTimeout(err: unknown): boolean {
  return err instanceof SyncError && /timed out/i.test(err.message);
}
