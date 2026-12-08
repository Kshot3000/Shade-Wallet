import { describe, expect, it, vi } from "vitest";
import type { WalletFacade } from "@midnightntwrk/wallet-sdk-facade";
import { ensureSpendableDust, estimateTransferFeeSpecks } from "../src/preview-send.js";

/**
 * Regression tests for the boarded DUST nit (2026-12-02): the send paths
 * used to wait only for spendable DUST > 0, so a wallet with a few specks
 * reached balancing and failed there with "could not balance dust"
 * (observed live in diag17). The wait must clear the transfer's fee.
 *
 * The facade here is a local fake — no network, no proof server.
 */

type Listener = (state: unknown) => void;

function fakeFacade(initialSpecks: bigint) {
  let specks = initialSpecks;
  const listeners = new Set<Listener>();
  const state = () => ({ dust: { balance: (_at: Date) => specks } });
  const facade = {
    waitForSyncedState: vi.fn(async () => state()),
    state: () => ({
      subscribe: (cb: Listener) => {
        listeners.add(cb);
        return { unsubscribe: () => listeners.delete(cb) };
      },
    }),
  };
  return {
    facade: facade as unknown as WalletFacade,
    emit(next: bigint) {
      specks = next;
      for (const cb of listeners) cb(state());
    },
  };
}

const noopReport = () => undefined;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("ensureSpendableDust fee gate", () => {
  it("resolves immediately when spendable DUST already covers the fee", async () => {
    const { facade } = fakeFacade(1_000n);
    await expect(ensureSpendableDust(facade, noopReport, 1_000, undefined, 500n)).resolves.toBeUndefined();
  });

  it("does NOT resolve on a positive balance below the fee, then resolves at the fee", async () => {
    const { facade, emit } = fakeFacade(5n);
    let settled = false;
    const pending = ensureSpendableDust(facade, noopReport, 5_000, undefined, 100n).then(() => {
      settled = true;
    });
    await delay(50);
    expect(settled).toBe(false);
    emit(99n);
    await delay(50);
    expect(settled).toBe(false);
    emit(100n);
    await pending;
    expect(settled).toBe(true);
  });

  it("times out naming the required fee when DUST stays positive but below it", async () => {
    const { facade } = fakeFacade(5n);
    await expect(ensureSpendableDust(facade, noopReport, 60, undefined, 100n)).rejects.toThrow(
      /100 specks/,
    );
  });

  it("keeps the historical > 0 behaviour when no fee is given", async () => {
    const { facade } = fakeFacade(1n);
    await expect(ensureSpendableDust(facade, noopReport, 1_000)).resolves.toBeUndefined();
  });
});

describe("estimateTransferFeeSpecks", () => {
  it("returns the facade fee and reverts the estimate recipe", async () => {
    const revert = vi.fn(async () => undefined);
    const facade = {
      transferTransaction: vi.fn(async () => ({ transaction: { fake: true } })),
      estimateTransactionFee: vi.fn(async () => 123n),
      revert,
    } as unknown as WalletFacade;
    const fee = await estimateTransferFeeSpecks(facade, [] as never, new Date(), () => 0);
    expect(fee).toBe(123n);
    expect(revert).toHaveBeenCalledTimes(1);
  });

  it("returns undefined instead of throwing when the facade cannot estimate", async () => {
    const facade = {
      transferTransaction: vi.fn(async () => {
        throw new Error("no dust yet");
      }),
    } as unknown as WalletFacade;
    await expect(estimateTransferFeeSpecks(facade, [] as never, new Date(), () => 0)).resolves.toBeUndefined();
  });
});
