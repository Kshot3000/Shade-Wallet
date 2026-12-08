import { InMemoryTransactionHistoryStorage, Token } from "@midnightntwrk/wallet-sdk-abstractions";
import { MidnightBech32m, UnshieldedAddress } from "@midnightntwrk/wallet-sdk-address-format";
import { isInsufficientDustForFeeError } from "@midnightntwrk/wallet-sdk-dust-wallet";
import { type DustKeysByEpoch, type DustWalletAPI, DustWallet } from "@midnightntwrk/wallet-sdk-dust-wallet";
import {
  type FacadeState,
  WalletEntrySchema,
  WalletFacade,
  mergeWalletEntries,
} from "@midnightntwrk/wallet-sdk-facade";
import { type ShieldedKeysByEpoch, type ShieldedWalletAPI, ShieldedWallet } from "@midnightntwrk/wallet-sdk-shielded";
import {
  PublicKey,
  UnshieldedWallet,
  createKeystore,
  type UnshieldedKeystore,
} from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import { decodeAddress } from "./address-codec.js";
import { isNightTokenType } from "./balances.js";
import { isNightCoin, nightCoinRegistration } from "./dust-status.js";
import { deriveWalletSeeds, facadeStartMaterial, wipeDerivedSeeds } from "./derive.js";
import { MainnetGatedError, NetworkError, SendError, SyncError } from "./errors.js";
import { assertActionAllowed } from "./networks.js";
import {
  DEFAULT_PREVIEW_SYNC_TIMEOUT_MS,
  buildPreviewSyncConfig,
  previewFacadeConfiguration,
} from "./preview-config.js";
import { lookupPreviewTransaction, waitForPreviewTransaction, type PreviewTransaction } from "./preview-tx.js";

export type PreviewSendOptions = {
  passphrase?: string;
  connection?: "local-node";
  proofServerUrl?: string;
  syncTimeoutMs?: number;
  confirmTimeoutMs?: number;
  ttlMs?: number;
  signal?: AbortSignal;
  now?: () => number;
  onStatus?: (status: PreviewSendStatus) => void;
  /** Official DustWallet skip of ledger-v8 dust history. Preview only. */
  skipLedgerV8DustHistory?: boolean;
};

export type PreviewSendStatus =
  | "starting"
  | "syncing"
  | "registering-dust"
  | "waiting-for-dust"
  | "building"
  | "proving"
  | "submitting"
  | "confirming";

export type PreviewSendResult = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  channel: "unshielded" | "shielded";
  from: string;
  to: string;
  amount: string;
  tokenType: string;
  txId: string;
  transaction: PreviewTransaction;
  dustRegistrationTxId?: string;
  dustRegistration?: PreviewTransaction;
};

const NIGHT_RAW = Token.night;
const DEFAULT_TTL_MS = 30 * 60 * 1000;

/**
 * Send unshielded tNIGHT on Preview (testnet) through WalletFacade 5.0.1.
 * Proving uses the local proof server on :6301 only. Mainnet is refused.
 * Registers unregistered NIGHT for DUST generation when fees need it.
 */
export async function sendUnshieldedPreview(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options: PreviewSendOptions = {},
): Promise<PreviewSendResult> {
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewUnshieldedAddress(destination);
  const tokenType = typeof NIGHT_RAW === "string" ? NIGHT_RAW : String(NIGHT_RAW);
  const config = buildPreviewSyncConfig(options);
  const syncTimeoutMs = options.syncTimeoutMs ?? Math.max(DEFAULT_PREVIEW_SYNC_TIMEOUT_MS, 12 * 60 * 1000);
  const confirmTimeoutMs = options.confirmTimeoutMs ?? 180_000;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const report = options.onStatus ?? (() => undefined);

  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
  let facade: WalletFacade | undefined;
  let dustRegistrationTxId: string | undefined;
  report("starting");

  try {
    facade = await openFacade(config, keystore, roleSeeds);
    await facade.start(facadeStartMaterial(roleSeeds));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);
    const from = String(state.unshielded.address);
    const available = nightBalance(state);
    if (available < amount) {
      throw new SendError(
        `Insufficient Preview (testnet) tNIGHT: available ${available} subunits, tried to send ${amount}.`,
      );
    }

    try {
      dustRegistrationTxId = await registerDustIfNeeded(
        facade,
        keystore,
        state,
        report,
        confirmTimeoutMs,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "unknown error";
      throw new SendError(`Preview (testnet) DUST registration failed: ${message}`);
    }
    const dustRegistration = dustRegistrationTxId
      ? await waitForPreviewTransaction(dustRegistrationTxId, { timeoutMs: confirmTimeoutMs })
      : undefined;

    const ttl = new Date((options.now ?? Date.now)() + ttlMs);
    const receiver = previewUnshieldedReceiver(to);
    const groups = [
      {
        type: "unshielded",
        outputs: [
          {
            type: NIGHT_RAW,
            receiverAddress: receiver,
            amount,
          },
        ],
      },
    ] as Parameters<WalletFacade["transferTransaction"]>[0];
    // Wait for enough spendable DUST to cover this transfer's actual fee,
    // not merely > 0 — a positive-but-too-small balance reaches balancing
    // and fails there (diag17, 2026-12-02). If the facade cannot estimate,
    // fall back to the > 0 wait rather than blocking the send.
    const feeSpecks = await estimateTransferFeeSpecks(facade, groups, ttl, options.now);
    await ensureSpendableDust(facade, report, 20 * 60 * 1000, options.signal, feeSpecks ?? 0n);

    report("building");
    let recipe = await facade.transferTransaction(groups, { ttl });
    recipe = (await facade.signRecipe(recipe, (data) => keystore.signDataAsync(data))) as typeof recipe;
    report("proving");
    const finalized = await facade.finalizeRecipe(recipe);
    report("submitting");
    const txId = String(await facade.submitTransaction(finalized));
    report("confirming");
    const transaction = await waitForPreviewTransaction(txId, { timeoutMs: confirmTimeoutMs });
    const result: PreviewSendResult = {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      channel: "unshielded",
      from,
      to,
      amount: amount.toString(),
      tokenType,
      txId,
      transaction,
    };
    if (dustRegistrationTxId && dustRegistration) {
      result.dustRegistrationTxId = dustRegistrationTxId;
      result.dustRegistration = dustRegistration;
    }
    return result;
  } catch (err) {
    if (err instanceof SendError || err instanceof NetworkError || err instanceof MainnetGatedError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SendError(
      dustRegistrationTxId
        ? `Preview (testnet) send failed after DUST registration ${dustRegistrationTxId}: ${message}`
        : `Preview (testnet) send failed: ${message}`,
    );
  } finally {
    wipeDerivedSeeds(roleSeeds);
    if (facade) {
      try {
        await facade.stop();
      } catch {
        // Stopping a half-started facade should not hide the send error.
      }
    }
  }
}

/**
 * Clearly labelled stand-in for proving and submitting an unshielded
 * Preview transfer. `kind: "simulated"` must never contact a proof
 * server. Live sends use the official proof server on :6301 instead.
 */
export type SimulatedPreviewProver = {
  kind: "simulated";
  proveAndSubmit: (recipe: SimulatedPreviewTransfer) => Promise<string>;
};

export type SimulatedPreviewTransfer = {
  to: string;
  amount: bigint;
};

export type SimulatedPreviewSendResult = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "simulated";
  channel: "unshielded" | "shielded";
  to: string;
  amount: string;
  txId: string;
};

/**
 * Build and "submit" an unshielded Preview transfer through a simulated
 * prover. Used by unit tests so they do not start a proof server or
 * touch the indexer. Mainnet destinations are still refused.
 */
export async function sendUnshieldedPreviewSimulated(
  destination: string,
  amount: bigint,
  prover: SimulatedPreviewProver,
): Promise<SimulatedPreviewSendResult> {
  if (prover.kind !== "simulated") {
    throw new SendError("This helper only accepts a clearly labelled simulated prover.");
  }
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewUnshieldedAddress(destination);
  const txId = await prover.proveAndSubmit({ to, amount });
  if (!txId) {
    throw new SendError("The simulated prover did not return a transaction id.");
  }
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "simulated",
    channel: "unshielded",
    to,
    amount: amount.toString(),
    txId,
  };
}

export function assertPreviewSendAllowed(): void {
  assertActionAllowed("preview", "sign");
  assertActionAllowed("preview", "broadcast");
}

export function assertPreviewUnshieldedAddress(encoded: string): string {
  const decoded = decodeAddress(encoded.trim());
  if (decoded.networkId === "mainnet") {
    throw new MainnetGatedError("send");
  }
  if (decoded.networkId !== "preview") {
    throw new SendError(
      `Shade can only send to a Preview (testnet) unshielded address. This address is on ${decoded.networkId}.`,
    );
  }
  if (decoded.kind !== "unshielded") {
    throw new SendError(
      `Shade can only send unshielded tNIGHT in this build. The destination is a ${decoded.kind} address.`,
    );
  }
  return decoded.encoded;
}

/** Official UnshieldedAddress object the facade transfer API requires. */
export function previewUnshieldedReceiver(encoded: string): UnshieldedAddress {
  const text = assertPreviewUnshieldedAddress(encoded);
  return UnshieldedAddress.codec.decode("preview", MidnightBech32m.parse(text));
}

export { lookupPreviewTransaction, waitForPreviewTransaction };

/**
 * Open a Preview WalletFacade whose shielded and dust wallets are built
 * from the wallet's own seeds.
 *
 * The shielded and dust wallets must NOT be built with `startEmpty`:
 * measured live on Preview (2026-12-01), a facade whose dust wallet was
 * built with `startEmpty` reports a fixed, seed-independent dust address
 * (the same for every mnemonic) even after `facade.start(seeds)`, and the
 * shielded wallet likewise reports placeholder keys. DUST generation
 * registered for the real wallet then accrues to an address the wallet
 * never watches, so the spendable DUST balance stays at zero forever.
 * Building both wallets with `startWithSeed` makes the facade's operative
 * shielded/DUST addresses identical to the locally derived ones
 * (`encodeWalletAddresses`), which the live regression test in
 * `test-live/facade-addresses.test.ts` pins down.
 */
export async function openFacade(
  config: ReturnType<typeof buildPreviewSyncConfig>,
  keystore: UnshieldedKeystore,
  walletSeeds: { shielded: Uint8Array; dust: Uint8Array },
): Promise<WalletFacade> {
  const txHistoryStorage = new InMemoryTransactionHistoryStorage(WalletEntrySchema, mergeWalletEntries);
  const configuration = previewFacadeConfiguration(config, txHistoryStorage);
  const unshieldedPublicKey = PublicKey.fromKeyStore(keystore);
  return WalletFacade.init({
    configuration,
    shielded: async (resolved) => {
      const Wallet = ShieldedWallet(resolved);
      return (await Wallet.startWithSeed(walletSeeds.shielded)) as unknown as ShieldedWalletAPI<ShieldedKeysByEpoch>;
    },
    unshielded: (resolved) => {
      const Wallet = UnshieldedWallet(resolved);
      return Wallet.startWithPublicKey(unshieldedPublicKey);
    },
    dust: async (resolved) => {
      const Wallet = DustWallet(resolved);
      return (await Wallet.startWithSeed(walletSeeds.dust)) as unknown as DustWalletAPI<DustKeysByEpoch>;
    },
  });
}

export async function waitForSync(facade: WalletFacade, timeoutMs: number, signal?: AbortSignal): Promise<FacadeState> {
  return new Promise<FacadeState>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new SyncError(`Preview (testnet) sync timed out after ${timeoutMs}ms before send.`));
    }, timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new SyncError("Preview (testnet) send was cancelled."));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    facade.waitForSyncedState().then(
      (state) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        resolve(state);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

function nightBalance(state: FacadeState): bigint {
  const balances = state.unshielded.balances;
  let total = 0n;
  for (const [tokenType, amount] of Object.entries(balances)) {
    if (isNightTokenType(tokenType)) total += BigInt(amount);
  }
  return total;
}


/**
 * Estimate the DUST fee (in specks) for a transfer on an already-synced
 * facade: build the recipe with `payFees: false`, ask the facade for the
 * fee, then revert so nothing is signed or submitted — the same pattern
 * as the standalone fee-estimate helpers. Returns undefined when the
 * facade cannot produce an estimate; callers then fall back to the
 * spendable > 0 wait instead of blocking the send on an estimate.
 */
export async function estimateTransferFeeSpecks(
  facade: WalletFacade,
  groups: Parameters<WalletFacade["transferTransaction"]>[0],
  ttl: Date,
  now: () => number = Date.now,
): Promise<bigint | undefined> {
  let recipe: Awaited<ReturnType<WalletFacade["transferTransaction"]>> | undefined;
  try {
    recipe = await facade.transferTransaction(groups, { ttl, payFees: false });
    const tx = "transaction" in recipe ? recipe.transaction : undefined;
    if (!tx) return undefined;
    return await facade.estimateTransactionFee(tx, { ttl, currentTime: new Date(now()) });
  } catch {
    return undefined;
  } finally {
    if (recipe) {
      try {
        await facade.revert(recipe, "Shade fee estimate only; nothing was signed.");
      } catch {
        // A failed revert should not hide the estimate outcome.
      }
    }
  }
}

export async function ensureSpendableDust(
  facade: WalletFacade,
  report: (status: PreviewSendStatus) => void,
  timeoutMs: number,
  signal?: AbortSignal,
  minSpecks = 0n,
): Promise<void> {
  report("waiting-for-dust");
  // waitForGeneratedDust ignores already-registered Night UTXOs: it only
  // projects unregistered Night used to cover a first-time registration fee.
  // After registration, spendable DUST is state.dust.balance(now). Projected
  // generation (estimateDustGeneration on flattened coins) is shown as
  // progress but does not by itself pay a transfer fee.
  //
  // The wait must clear the actual fee, not just zero: with only a few
  // specks spendable, balancing fails later with "could not balance dust"
  // (observed live in diag17, 2026-12-02). Callers that know the fee pass
  // it as minSpecks; without one the historical > 0 check applies.
  const required = minSpecks > 0n ? minSpecks : 1n;
  const spendable = (state: FacadeState): bigint => {
    try {
      return state.dust.balance(new Date());
    } catch {
      return 0n;
    }
  };
  try {
    const snapshot = await facade.waitForSyncedState();
    if (spendable(snapshot) >= required) return;
  } catch {
    // Fall through to the live state subscription.
  }
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SyncError("Preview (testnet) send was cancelled."));
      return;
    }
    const timer = setTimeout(() => {
      subscription.unsubscribe();
      clearInterval(tick);
      reject(
        new SendError(
          minSpecks > 0n
            ? `Timed out after ${timeoutMs}ms waiting for spendable DUST in the dust wallet to reach the ${minSpecks} specks this transfer's fee needs. Projected generation on registered Night is not the same as a spendable DUST coin.`
            : `Timed out after ${timeoutMs}ms waiting for spendable DUST in the dust wallet after Night was registered. Projected generation on registered Night is not the same as a spendable DUST coin.`,
        ),
      );
    }, timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      clearInterval(tick);
      subscription.unsubscribe();
      reject(new SyncError("Preview (testnet) send was cancelled."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const check = (state: FacadeState) => {
      if (spendable(state) >= required) {
        clearTimeout(timer);
        clearInterval(tick);
        signal?.removeEventListener("abort", onAbort);
        subscription.unsubscribe();
        resolve();
        return true;
      }
      return false;
    };
    const subscription = facade.state().subscribe((state) => {
      try {
        check(state);
      } catch {
        // Dust state can throw until the registration is applied.
      }
    });
    // Re-read on a timer as well: dust.balance(time) is time-dependent, so a
    // quiet state stream would otherwise never notice newly accrued specks.
    const tick = setInterval(() => {
      void facade.waitForSyncedState().then((state) => check(state)).catch(() => undefined);
    }, 5_000);
  });
}

function nightCoins(
  state: FacadeState,
  registered: boolean,
): FacadeState["unshielded"]["availableCoins"][number][] {
  return [...state.unshielded.availableCoins].filter((coin) => {
    return isNightCoin(coin) && nightCoinRegistration(coin) === registered;
  });
}

function unregisteredNight(state: FacadeState): FacadeState["unshielded"]["availableCoins"][number][] {
  return nightCoins(state, false);
}

export async function registerDustIfNeeded(
  facade: WalletFacade,
  keystore: UnshieldedKeystore,
  initial: FacadeState,
  report: (status: PreviewSendStatus) => void,
  confirmTimeoutMs: number,
): Promise<string | undefined> {
  const coins = unregisteredNight(initial);
  if (coins.length === 0) return undefined;
  report("registering-dust");
  const verifyingKey = keystore.getPublicKey();
  const sign = (data: Uint8Array) => keystore.signDataAsync(data);
  const register = () => facade.registerNightUtxosForDustGeneration(coins, verifyingKey, sign);
  let recipe: Awaited<ReturnType<typeof register>>;
  try {
    recipe = await register();
  } catch (err) {
    if (!isInsufficientDustForFeeError(err) || (err as { estimate?: { _tag?: string } }).estimate?._tag !== "Reachable") {
      throw err;
    }
    report("waiting-for-dust");
    const seconds = Number((err as { estimate?: { seconds?: unknown } }).estimate?.seconds ?? 300);
    const fee = (err as { fee: bigint }).fee;
    const timeoutMs = Number.isFinite(seconds) ? seconds * 1000 + 60_000 : 10 * 60 * 1000;
    await facade.waitForGeneratedDust(coins, fee, { timeoutMs });
    recipe = await register();
  }
  report("proving");
  const finalized = await facade.finalizeRecipe(recipe);
  report("submitting");
  const txId = String(await facade.submitTransaction(finalized));
  report("confirming");
  await waitForPreviewTransaction(txId, { timeoutMs: confirmTimeoutMs });
  report("waiting-for-dust");
  // Give the Dust wallet a short window to apply the registration. The
  // transfer itself also waits for Dust trees when paying fees.
  await new Promise((resolve) => setTimeout(resolve, 15_000));
  return txId;
}

export type PreviewFeeEstimate = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet" | "simulated";
  source: "facade-estimate" | "simulated";
  fee: string;
  to: string;
  amount: string;
};

export type SimulatedPreviewFeeEstimator = {
  kind: "simulated";
  estimateFee: (input: { to: string; amount: bigint }) => Promise<bigint>;
};

/**
 * Estimate the DUST fee for an unshielded Preview transfer through a
 * clearly labelled simulated estimator. Unit tests use this so they do
 * not start a proof server or touch the indexer. Mainnet is refused.
 */
export async function estimateUnshieldedPreviewFeeSimulated(
  destination: string,
  amount: bigint,
  estimator: SimulatedPreviewFeeEstimator,
): Promise<PreviewFeeEstimate> {
  if (estimator.kind !== "simulated") {
    throw new SendError("This helper only accepts a clearly labelled simulated fee estimator.");
  }
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewUnshieldedAddress(destination);
  const fee = await estimator.estimateFee({ to, amount });
  if (fee < 0n) {
    throw new SendError("The simulated fee estimator returned a negative fee.");
  }
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "simulated",
    source: "simulated",
    fee: fee.toString(),
    to,
    amount: amount.toString(),
  };
}

/**
 * Build an unshielded Preview transfer without paying fees, ask the
 * facade for the total DUST fee (transfer plus balancing), then revert
 * the recipe so nothing is signed or submitted. Mainnet is refused.
 * Proving is not required for this estimate.
 */
export async function estimateUnshieldedPreviewFee(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options: PreviewSendOptions = {},
): Promise<PreviewFeeEstimate> {
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewUnshieldedAddress(destination);
  const config = buildPreviewSyncConfig(options);
  const syncTimeoutMs = options.syncTimeoutMs ?? Math.max(DEFAULT_PREVIEW_SYNC_TIMEOUT_MS, 12 * 60 * 1000);
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const report = options.onStatus ?? (() => undefined);
  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
  let facade: WalletFacade | undefined;
  report("starting");
  try {
    facade = await openFacade(config, keystore, roleSeeds);
    await facade.start(facadeStartMaterial(roleSeeds));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);
    const available = nightBalance(state);
    if (available < amount) {
      throw new SendError(
        `Insufficient Preview (testnet) tNIGHT: available ${available} subunits, tried to estimate a send of ${amount}.`,
      );
    }
    report("building");
    const now = options.now ?? Date.now;
    const ttl = new Date(now() + ttlMs);
    const receiver = previewUnshieldedReceiver(to);
    const recipe = await facade.transferTransaction(
      [
        {
          type: "unshielded",
          outputs: [{ type: NIGHT_RAW, receiverAddress: receiver, amount }],
        },
      ],
      { ttl, payFees: false },
    );
    try {
      const tx = "transaction" in recipe ? recipe.transaction : undefined;
      if (!tx) {
        throw new SendError("The facade did not return a transaction to estimate a fee for.");
      }
      const fee = await facade.estimateTransactionFee(tx, { ttl, currentTime: new Date(now()) });
      return {
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        source: "facade-estimate",
        fee: fee.toString(),
        to,
        amount: amount.toString(),
      };
    } finally {
      try {
        await facade.revert(recipe, "Shade fee estimate only; nothing was signed.");
      } catch {
        // A failed revert should not hide the estimate.
      }
    }
  } catch (err) {
    if (err instanceof SendError || err instanceof NetworkError || err instanceof MainnetGatedError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "unknown error";
    throw new SendError(`Preview (testnet) fee estimate failed: ${message}`);
  } finally {
    wipeDerivedSeeds(roleSeeds);
    if (facade) {
      try {
        await facade.stop();
      } catch {
        // Stopping a half-started facade should not hide the estimate error.
      }
    }
  }
}


export {
  type ShieldedPreviewSendResult,
  type SimulatedShieldedPreviewSendResult,
  assertPreviewShieldedAddress,
  previewShieldedReceiver,
  sendShieldedPreview,
  sendShieldedPreviewSimulated,
  estimateShieldedPreviewFee,
  estimateShieldedPreviewFeeSimulated,
} from "./preview-shielded-send.js";
