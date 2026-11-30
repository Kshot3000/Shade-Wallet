/**
 * Live Preview (testnet) execution of a dapp-provided Connector
 * transaction, after the per-origin approval screen. Proving uses
 * :6301. Mainnet is refused. Unit tests should call the labelled
 * simulated executor instead of this function.
 */
import { Transaction } from "@midnightntwrk/ledger-v9";
import { ProtocolVersion, WalletTransaction, type TransactionStage } from "@midnightntwrk/wallet-sdk-abstractions";
import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { createKeystore } from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import { deriveWalletSeeds, wipeDerivedSeeds } from "./derive.js";
import { MainnetGatedError, NetworkError, SendError, SyncError } from "./errors.js";
import { mnemonicToMasterSeed, wipeBytes } from "./mnemonic.js";
import {
  DEFAULT_PREVIEW_SYNC_TIMEOUT_MS,
  buildPreviewSyncConfig,
} from "./preview-config.js";
import { SHADE_LOCAL_PROOF_SERVER_URL } from "./proof-server.js";
import {
  type ConnectorTxMethod,
  type ConnectorTxSummary,
  assertConnectorTxAllowed,
  parseConnectorTxArg,
  summarizeConnectorTransaction,
} from "./connector-tx.js";
import {
  type PreviewSendOptions,
  ensureSpendableDust,
  openFacade,
  registerDustIfNeeded,
  waitForSync,
} from "./preview-send.js";

export type PreviewConnectorTxResult = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  method: ConnectorTxMethod;
  summary: ConnectorTxSummary;
  result: unknown;
};

const DEFAULT_TTL_MS = 30 * 60 * 1000;

function payFeesFrom(args: unknown[]): boolean {
  const options = args[1];
  if (typeof options === "object" && options !== null && "payFees" in options) {
    return Boolean((options as { payFees?: unknown }).payFees);
  }
  return true;
}

function markersFor(stage: TransactionStage): ["signature" | "signature-erased", "proof" | "pre-proof" | "no-proof", "binding" | "pre-binding" | "no-binding"] {
  if (stage === "Unproven") return ["signature", "pre-proof", "pre-binding"];
  if (stage === "Unbound") return ["signature", "proof", "pre-binding"];
  return ["signature", "proof", "binding"];
}

function hexToBytesOrThrow(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function adoptWire(args: unknown[]): WalletTransaction {
  const parsed = parseConnectorTxArg(args[0]);
  if (!parsed.txHex || !parsed.stage || !parsed.protocolVersion) {
    throw new SendError(
      "Shade needs a WalletFacade wire envelope (wireFormat 1, protocolVersion, stage, transaction hex) to balance or submit this Preview (testnet) transaction.",
    );
  }
  try {
    const [markerS, markerP, markerB] = markersFor(parsed.stage);
    const ledgerTx = Transaction.deserialize(markerS, markerP, markerB, hexToBytesOrThrow(parsed.txHex));
    const version = ProtocolVersion.ProtocolVersion(BigInt(parsed.protocolVersion));
    return WalletTransaction.adopt(parsed.stage, ledgerTx, version);
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SendError(`Shade could not decode the dapp-provided Preview (testnet) transaction: ${message}`);
  }
}

function toWireJson(handle: WalletTransaction): string {
  return JSON.stringify(WalletTransaction.toWire(handle));
}

/**
 * Balance, prove, or submit a dapp-provided transaction on Preview
 * (testnet) through WalletFacade 5.0.1. Call this only after the
 * per-origin approval screen. Mainnet is refused.
 */
export async function executePreviewConnectorTransaction(
  mnemonic: string,
  method: ConnectorTxMethod,
  args: unknown[] = [],
  options: PreviewSendOptions & { origin?: string } = {},
): Promise<PreviewConnectorTxResult> {
  assertConnectorTxAllowed(method, args);
  const origin = options.origin ?? "approved-origin";
  const summary = summarizeConnectorTransaction(origin, method, args);

  if (method === "getProvingProvider") {
    return {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      method,
      summary,
      result: {
        granted: true,
        networkId: "preview",
        proverServerUri: options.proofServerUrl ?? SHADE_LOCAL_PROOF_SERVER_URL,
      },
    };
  }

  const config = buildPreviewSyncConfig({
    ...(options.proofServerUrl === undefined ? {} : { proofServerUrl: options.proofServerUrl }),
    ...(options.skipLedgerV8DustHistory === undefined
      ? {}
      : { skipLedgerV8DustHistory: options.skipLedgerV8DustHistory }),
  });
  const syncTimeoutMs = options.syncTimeoutMs ?? Math.max(DEFAULT_PREVIEW_SYNC_TIMEOUT_MS, 12 * 60 * 1000);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const report = options.onStatus ?? (() => undefined);
  const masterSeed = await mnemonicToMasterSeed(mnemonic, options.passphrase ?? "");
  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
  let facade: Awaited<ReturnType<typeof openFacade>> | undefined;
  report("starting");

  try {
    const handle = adoptWire(args);
    facade = await openFacade(config, keystore);
    await facade.start(WalletSeeds.fromMasterSeed(masterSeed));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);

    if (method !== "submitTransaction" && payFeesFrom(args)) {
      try {
        await registerDustIfNeeded(facade, keystore, state, report, options.confirmTimeoutMs ?? 180_000);
        await ensureSpendableDust(facade, report, options.syncTimeoutMs ?? 2 * 60 * 1000, options.signal);
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown error";
        throw new SendError(`Preview (testnet) DUST was not available to pay a connector fee: ${message}`);
      }
    }

    const ttl = new Date((options.now ?? Date.now)() + ttlMs);
    if (method === "submitTransaction") {
      if (handle.stage !== "Finalized") {
        throw new SendError("submitTransaction expects a finalized Preview (testnet) transaction.");
      }
      report("submitting");
      await facade.submitTransaction(handle as WalletTransaction<"Finalized">);
      return {
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        method,
        summary,
        result: undefined,
      };
    }

    report("building");
    const stage = handle.stage;
    let recipe;
    if (method === "balanceUnsealedTransaction" && stage === "Unproven") {
      recipe = await facade.balanceUnprovenTransaction(handle as WalletTransaction<"Unproven">, { ttl });
    } else if (method === "balanceUnsealedTransaction" && stage === "Unbound") {
      recipe = await facade.balanceUnboundTransaction(handle as WalletTransaction<"Unbound">, { ttl });
    } else if (method === "balanceSealedTransaction") {
      if (stage !== "Finalized") {
        throw new SendError("balanceSealedTransaction expects a sealed (finalized) Preview (testnet) transaction.");
      }
      recipe = await facade.balanceFinalizedTransaction(handle as WalletTransaction<"Finalized">, { ttl });
    } else {
      throw new SendError(
        `Shade cannot ${method} a transaction at stage ${stage} on Preview (testnet).`,
      );
    }
    recipe = await facade.signRecipe(recipe, (data) => keystore.signDataAsync(data));
    report("proving");
    const finalized = await facade.finalizeRecipe(recipe);
    return {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      method,
      summary,
      result: toWireJson(finalized),
    };
  } catch (err) {
    if (err instanceof SendError || err instanceof NetworkError || err instanceof MainnetGatedError || err instanceof SyncError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SendError(`Preview (testnet) connector ${method} failed: ${message}`);
  } finally {
    wipeBytes(masterSeed);
    wipeDerivedSeeds(roleSeeds);
    if (facade) {
      try {
        await facade.stop();
      } catch {
        // Stopping a half-started facade should not hide the execute error.
      }
    }
  }
}
