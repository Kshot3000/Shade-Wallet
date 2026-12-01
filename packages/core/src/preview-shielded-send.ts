/**
 * Shielded tNIGHT send on Preview (testnet). Proving uses the local
 * proof server on :6301 only. Mainnet is refused. Unit tests use a
 * clearly labelled simulated prover.
 */
import { Token } from "@midnightntwrk/wallet-sdk-abstractions";
import { MidnightBech32m, ShieldedAddress } from "@midnightntwrk/wallet-sdk-address-format";
import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { createKeystore } from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import { decodeAddress } from "./address-codec.js";
import { isNightTokenType } from "./balances.js";
import { deriveWalletSeeds, wipeDerivedSeeds } from "./derive.js";
import { MainnetGatedError, NetworkError, SendError } from "./errors.js";
import { mnemonicToMasterSeed, wipeBytes } from "./mnemonic.js";
import {
  DEFAULT_PREVIEW_SYNC_TIMEOUT_MS,
  buildPreviewSyncConfig,
} from "./preview-config.js";
import {
  type PreviewFeeEstimate,
  type PreviewSendOptions,
  type PreviewSendResult,
  type PreviewSendStatus,
  type SimulatedPreviewFeeEstimator,
  type SimulatedPreviewProver,
  type SimulatedPreviewSendResult,
  assertPreviewSendAllowed,
  ensureSpendableDust,
  openFacade,
  registerDustIfNeeded,
  waitForSync,
} from "./preview-send.js";
import { waitForPreviewTransaction } from "./preview-tx.js";
import type { FacadeState } from "@midnightntwrk/wallet-sdk-facade";

const NIGHT_RAW = Token.night;
const DEFAULT_TTL_MS = 30 * 60 * 1000;

export type ShieldedPreviewSendResult = PreviewSendResult & {
  channel: "shielded";
};

export type SimulatedShieldedPreviewSendResult = SimulatedPreviewSendResult & {
  channel: "shielded";
};

function shieldedNightBalance(state: FacadeState): bigint {
  const balances = state.shielded.balances;
  let total = 0n;
  for (const [tokenType, amount] of Object.entries(balances)) {
    if (isNightTokenType(tokenType)) total += BigInt(amount);
  }
  return total;
}

export function assertPreviewShieldedAddress(encoded: string): string {
  const decoded = decodeAddress(encoded.trim());
  if (decoded.networkId === "mainnet") {
    throw new MainnetGatedError("send");
  }
  if (decoded.networkId !== "preview") {
    throw new SendError(
      `Shade can only send to a Preview (testnet) shielded address. This address is on ${decoded.networkId}.`,
    );
  }
  if (decoded.kind !== "shielded") {
    throw new SendError(
      `Shade can only send shielded tNIGHT to a shielded Preview (testnet) address. The destination is a ${decoded.kind} address.`,
    );
  }
  return decoded.encoded;
}

/** Official ShieldedAddress object the facade transfer API requires. */
export function previewShieldedReceiver(encoded: string): ShieldedAddress {
  const text = assertPreviewShieldedAddress(encoded);
  return ShieldedAddress.codec.decode("preview", MidnightBech32m.parse(text));
}

/**
 * Send shielded tNIGHT on Preview (testnet) through WalletFacade 5.0.1.
 * Proving uses the local proof server on :6301 only. Mainnet is refused.
 * Fees are paid in spendable DUST; Night is registered for generation if needed.
 */
export async function sendShieldedPreview(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options: PreviewSendOptions = {},
): Promise<ShieldedPreviewSendResult> {
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewShieldedAddress(destination);
  const tokenType = typeof NIGHT_RAW === "string" ? NIGHT_RAW : String(NIGHT_RAW);
  const config = buildPreviewSyncConfig({
    ...(options.proofServerUrl === undefined ? {} : { proofServerUrl: options.proofServerUrl }),
    ...(options.skipLedgerV8DustHistory === undefined
      ? {}
      : { skipLedgerV8DustHistory: options.skipLedgerV8DustHistory }),
  });
  const syncTimeoutMs = options.syncTimeoutMs ?? Math.max(DEFAULT_PREVIEW_SYNC_TIMEOUT_MS, 12 * 60 * 1000);
  const confirmTimeoutMs = options.confirmTimeoutMs ?? 180_000;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const report = options.onStatus ?? (() => undefined);

  const masterSeed = await mnemonicToMasterSeed(mnemonic, options.passphrase ?? "");
  const roleSeeds = await deriveWalletSeeds(mnemonic, { passphrase: options.passphrase ?? "" });
  const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
  let facade: Awaited<ReturnType<typeof openFacade>> | undefined;
  let dustRegistrationTxId: string | undefined;
  report("starting");

  try {
    facade = await openFacade(config, keystore, roleSeeds);
    await facade.start(WalletSeeds.fromMasterSeed(masterSeed));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);
    const from = String(state.shielded.address ?? "");
    const available = shieldedNightBalance(state);
    if (available < amount) {
      throw new SendError(
        `Insufficient Preview (testnet) shielded tNIGHT: available ${available} subunits, tried to send ${amount}.`,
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

    await ensureSpendableDust(facade, report, 20 * 60 * 1000, options.signal);

    report("building");
    const ttl = new Date((options.now ?? Date.now)() + ttlMs);
    const receiver = previewShieldedReceiver(to);
    let recipe = await facade.transferTransaction(
      [
        {
          type: "shielded",
          outputs: [
            {
              type: NIGHT_RAW,
              receiverAddress: receiver,
              amount,
            },
          ],
        },
      ],
      { ttl },
    );
    recipe = (await facade.signRecipe(recipe, (data) => keystore.signDataAsync(data))) as typeof recipe;
    report("proving");
    const finalized = await facade.finalizeRecipe(recipe);
    report("submitting");
    const txId = String(await facade.submitTransaction(finalized));
    report("confirming");
    const transaction = await waitForPreviewTransaction(txId, { timeoutMs: confirmTimeoutMs });
    const result: ShieldedPreviewSendResult = {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      channel: "shielded",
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
        ? `Preview (testnet) shielded send failed after DUST registration ${dustRegistrationTxId}: ${message}`
        : `Preview (testnet) shielded send failed: ${message}`,
    );
  } finally {
    wipeBytes(masterSeed);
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
 * Clearly labelled stand-in for proving and submitting a shielded
 * Preview transfer. `kind: "simulated"` must never contact a proof
 * server. Live sends use the official proof server on :6301 instead.
 */
export async function sendShieldedPreviewSimulated(
  destination: string,
  amount: bigint,
  prover: SimulatedPreviewProver,
): Promise<SimulatedShieldedPreviewSendResult> {
  if (prover.kind !== "simulated") {
    throw new SendError("This helper only accepts a clearly labelled simulated prover.");
  }
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewShieldedAddress(destination);
  const txId = await prover.proveAndSubmit({ to, amount });
  if (!txId) {
    throw new SendError("The simulated prover did not return a transaction id.");
  }
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "simulated",
    channel: "shielded",
    to,
    amount: amount.toString(),
    txId,
  };
}

export async function estimateShieldedPreviewFeeSimulated(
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
  const to = assertPreviewShieldedAddress(destination);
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
 * Build a shielded Preview transfer without paying fees, ask the
 * facade for the total DUST fee, then revert the recipe so nothing
 * is signed or submitted. Mainnet is refused.
 */
export async function estimateShieldedPreviewFee(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options: PreviewSendOptions = {},
): Promise<PreviewFeeEstimate> {
  assertPreviewSendAllowed();
  if (amount <= 0n) {
    throw new SendError("The send amount must be greater than zero.");
  }
  const to = assertPreviewShieldedAddress(destination);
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
    facade = await openFacade(config, keystore, roleSeeds);
    await facade.start(WalletSeeds.fromMasterSeed(masterSeed));
    report("syncing");
    const state = await waitForSync(facade, syncTimeoutMs, options.signal);
    const available = shieldedNightBalance(state);
    if (available < amount) {
      throw new SendError(
        `Insufficient Preview (testnet) shielded tNIGHT: available ${available} subunits, tried to estimate a send of ${amount}.`,
      );
    }
    report("building");
    const now = options.now ?? Date.now;
    const ttl = new Date(now() + ttlMs);
    const receiver = previewShieldedReceiver(to);
    const recipe = await facade.transferTransaction(
      [
        {
          type: "shielded",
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
    throw new SendError(`Preview (testnet) shielded fee estimate failed: ${message}`);
  } finally {
    wipeBytes(masterSeed);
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
