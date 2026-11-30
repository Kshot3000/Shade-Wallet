import * as ledgerV8 from "@midnightntwrk/ledger-v8";
import * as ledgerV9 from "@midnightntwrk/ledger-v9";
import {
  InMemoryTransactionHistoryStorage,
  ProtocolVersion,
} from "@midnightntwrk/wallet-sdk-abstractions";
import {
  DustWallet,
  DustWalletTypes,
} from "@midnightntwrk/wallet-sdk-dust-wallet";
import {
  ShieldedWallet,
  ShieldedWalletTypes,
} from "@midnightntwrk/wallet-sdk-shielded";
import {
  PublicKey,
  UnshieldedWallet,
  UnshieldedWalletTypes,
  createKeystore,
} from "@midnightntwrk/wallet-sdk-unshielded-wallet";

import {
  type BalanceSnapshot,
  type BalanceStateSource,
  balanceSnapshotFromState,
  sumCoinsByType,
} from "./balances.js";
import { type DerivedSeeds } from "./derive.js";
import { SyncError } from "./errors.js";
import {
  prepareEndpoints,
  type ShadeNetworkId,
} from "./networks.js";
import { resolveProofServerUrl } from "./proof-server.js";

/**
 * Phase 2, slice 2 — wallet balance sync via the official Wallet SDK
 * (versions per docs/STACK.md: shielded / unshielded 4.0.1, DUST
 * 5.1.0, abstractions 3.0.0).
 *
 * A sync session is created for a network, started from an unlocked
 * session's derived seeds, and read once all three wallets
 * (unshielded, shielded, DUST) report synced. The result is Shade's
 * own {@link BalanceSnapshot} — the three balances stay separate,
 * exactly as the plan requires.
 *
 * Composition note: the three wallets are composed directly, not
 * through `@midnightntwrk/wallet-sdk-facade` 5.0.1. The facade's
 * `InitParams` asks its factories for wallet API instances, while
 * the shipped wallet packages (4.0.1 / 5.1.0) return wallet *classes*
 * from `ShieldedWallet(config)` / `DustWallet(config)` /
 * `UnshieldedWallet(config)` — the facade's own doc example does not
 * typecheck against them. Composing the wallets directly uses only
 * documented, typed surfaces: `startWithKeys` / `startWithPublicKey`,
 * `start`, `waitForSyncedState`, and each wallet's
 * `coinsAndBalances`. A later slice can revisit the facade if its
 * types and the wallet packages converge.
 *
 * Gating is inherited from `prepareEndpoints`: mainnet is refused,
 * simulated is refused, and Preprod requires a runtime Blockfrost
 * token (never committed). The default network is Preview (testnet).
 *
 * The sync engine is injectable so the session wiring (gating,
 * config, timeout, stop-on-close) is unit-tested without a network.
 * The live path is covered by the opt-in live test
 * (`SHADE_LIVE_SYNC=1 npm test`), never by the default suite.
 *
 * No transaction is built, signed, or submitted here, and no proof
 * is generated: sync and balance reads do neither. The proof-server
 * URL is only validated (Shade's local server, port 6301) so a bad
 * value fails now instead of at the first shielded send in Phase 3.
 */

/**
 * The sync engine seam: start from seeds, wait until all three
 * wallets report synced, produce the structural balance source, stop.
 */
export type SyncEngine = {
  start: (seeds: DerivedSeeds) => Promise<void>;
  waitForSyncedState: () => Promise<BalanceStateSource>;
  stop: () => Promise<void>;
};

export type SyncSessionOptions = {
  /** Runtime Blockfrost token for Preprod. Never committed or logged. */
  blockfrostProjectId?: string;
  /** Proof-server URL override; default is Shade's local server on port 6301. */
  proofServerUrl?: string;
  /** Max time to wait for all three wallets to report synced. Default 10 minutes. */
  syncTimeoutMs?: number;
  /** Injectable sync engine for tests. Default builds the real SDK wallets. */
  engineFactory?: (config: SyncEngineConfig) => Promise<SyncEngine>;
};

export type SyncEngineConfig = {
  networkId: ShadeNetworkId;
  label: string;
  indexerHttpUrl: string;
  indexerWsUrl: string;
  nodeWsUrl: string;
  proofServerUrl: URL;
};

export type BalanceSyncSession = {
  readonly networkId: ShadeNetworkId;
  readonly label: string;
  /** Start sync, wait for the synced state, and read one snapshot. */
  syncAndSnapshot: (seeds: DerivedSeeds) => Promise<BalanceSnapshot>;
  /** Stop the underlying wallets. Safe to call more than once. */
  close: () => Promise<void>;
};

const DEFAULT_SYNC_TIMEOUT_MS = 10 * 60 * 1000;

export function createBalanceSyncSession(
  networkId: ShadeNetworkId = "preview",
  options: SyncSessionOptions = {},
): BalanceSyncSession {
  const endpoints = prepareEndpoints(
    networkId,
    options.blockfrostProjectId === undefined
      ? {}
      : { blockfrostProjectId: options.blockfrostProjectId },
  );
  const proofServer = resolveProofServerUrl(options.proofServerUrl);
  const config: SyncEngineConfig = {
    networkId: endpoints.networkId,
    label: endpoints.label,
    indexerHttpUrl: endpoints.indexerHttp,
    indexerWsUrl: endpoints.indexerWs,
    nodeWsUrl: endpoints.nodeWs,
    proofServerUrl: proofServer.url,
  };
  const timeoutMs = options.syncTimeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new SyncError("Sync timeout must be a positive number of milliseconds.");
  }
  const factory = options.engineFactory ?? defaultSyncEngine;

  let engine: SyncEngine | null = null;
  let closed = false;

  async function ensureEngine(): Promise<SyncEngine> {
    if (closed) {
      throw new SyncError("This sync session is closed.");
    }
    engine ??= await factory(config);
    return engine;
  }

  return {
    networkId: endpoints.networkId,
    label: endpoints.label,
    async syncAndSnapshot(seeds: DerivedSeeds): Promise<BalanceSnapshot> {
      const instance = await ensureEngine();
      try {
        await instance.start(seeds);
        const source = await withTimeout(
          instance.waitForSyncedState(),
          timeoutMs,
          config.label,
        );
        return balanceSnapshotFromState(source, {
          networkId: config.networkId,
          label: config.label,
        });
      } catch (err) {
        if (err instanceof SyncError) throw err;
        throw new SyncError(
          `Balance sync against ${config.label} failed: ${errorMessage(err)}`,
        );
      }
    },
    async close(): Promise<void> {
      closed = true;
      if (engine) {
        const instance = engine;
        engine = null;
        await instance.stop();
      }
    },
  };
}

async function defaultSyncEngine(
  config: SyncEngineConfig,
): Promise<SyncEngine> {
  const indexerClientConnection = {
    indexerHttpUrl: config.indexerHttpUrl,
    indexerWsUrl: config.indexerWsUrl,
  };
  // Preview (relaunched 2026-11-07) is a ledger-v9-native chain, as
  // are the other networks Shade syncs in this phase; the wallets
  // also probe the chain's first-block version before choosing a
  // variant. This is the same schedule the facade presets.
  const forks = ProtocolVersion.V9NativeForkSchedule;

  const shielded = await ShieldedWallet({
    networkId: config.networkId,
    indexerClientConnection,
    forks,
    txHistoryStorage: new InMemoryTransactionHistoryStorage(
      ShieldedWalletTypes.ShieldedTransactionHistoryEntrySchema,
    ),
  });
  const unshielded = await UnshieldedWallet({
    networkId: config.networkId,
    indexerClientConnection,
    forks,
    relayURL: new URL(config.nodeWsUrl),
    txHistoryStorage: new InMemoryTransactionHistoryStorage(
      UnshieldedWalletTypes.UnshieldedTransactionHistoryEntrySchema,
    ),
  });
  const dust = await DustWallet({
    networkId: config.networkId,
    indexerClientConnection,
    forks,
    // Only affects DUST fee estimation in later phases, not sync or
    // balance reads. 20 blocks of margin over the estimated fee.
    costParameters: { feeBlocksMargin: 20 },
    txHistoryStorage: new InMemoryTransactionHistoryStorage(
      DustWalletTypes.DustTransactionHistoryEntrySchema,
    ),
  });

  type ShieldedInstance = Awaited<ReturnType<typeof shielded.startWithKeys>>;
  type UnshieldedInstance = Awaited<
    ReturnType<typeof unshielded.startWithPublicKey>
  >;
  type DustInstance = Awaited<ReturnType<typeof dust.startWithKeys>>;
  let shieldedWallet: ShieldedInstance | null = null;
  let unshieldedWallet: UnshieldedInstance | null = null;
  let dustWallet: DustInstance | null = null;

  return {
    async start(seeds: DerivedSeeds): Promise<void> {
      const shieldedKeys = {
        v8: ledgerV8.ZswapSecretKeys.fromSeed(seeds.shielded),
        v9: ledgerV9.ZswapSecretKeys.fromSeed(seeds.shielded),
      };
      shieldedWallet = await shielded.startWithKeys(shieldedKeys);
      await shieldedWallet.start(shieldedKeys);

      const keystore = createKeystore(
        { kind: "schnorr", secret: Buffer.from(seeds.unshielded) },
        config.networkId,
      );
      unshieldedWallet = await unshielded.startWithPublicKey(
        PublicKey.fromKeyStore(keystore),
      );
      await unshieldedWallet.start();

      const dustKeys = {
        v8: ledgerV8.DustSecretKey.fromSeed(seeds.dust),
        v9: ledgerV9.DustSecretKey.fromSeed(seeds.dust),
      };
      dustWallet = await dust.startWithKeys(dustKeys);
      await dustWallet.start(dustKeys);
    },
    async waitForSyncedState(): Promise<BalanceStateSource> {
      if (!shieldedWallet || !unshieldedWallet || !dustWallet) {
        throw new SyncError("The sync engine has not been started.");
      }
      const [shieldedState, unshieldedState, dustState] = await Promise.all([
        shieldedWallet.waitForSyncedState(),
        unshieldedWallet.waitForSyncedState(),
        dustWallet.waitForSyncedState(),
      ]);
      const now = new Date();
      return {
        isSynced:
          shieldedState.progress.isStrictlyComplete() &&
          unshieldedState.progress.isStrictlyComplete() &&
          dustState.progress.isStrictlyComplete(),
        unshieldedAvailable: unshieldedState.balances,
        unshieldedPending: sumCoinsByType(
          unshieldedState.pendingCoins.map((coin) => ({
            type: coin.utxo.type,
            value: coin.utxo.value,
          })),
        ),
        shieldedAvailable: shieldedState.balances,
        shieldedPending: sumCoinsByType(
          shieldedState.pendingCoins.map((pending) => ({
            type: pending.coin.type,
            value: pending.coin.value,
          })),
        ),
        dustAvailableSpecks: dustState.balance(now),
        nightUtxos: unshieldedState.availableCoins.map((coin) => ({
          registeredForDustGeneration: coin.meta.registeredForDustGeneration,
        })),
      };
    },
    async stop(): Promise<void> {
      await Promise.all([
        shieldedWallet?.stop(),
        unshieldedWallet?.stop(),
        dustWallet?.stop(),
      ]);
      shieldedWallet = null;
      unshieldedWallet = null;
      dustWallet = null;
    },
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new SyncError(
          `Timed out after ${timeoutMs} ms waiting for the wallet to sync against ${label}. The snapshot was not read; sync may simply need longer on a fresh wallet.`,
        ),
      );
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
