import { describe, expect, it, vi } from "vitest";
import { MainnetGatedError, MnemonicError, SyncError } from "../src/errors.js";
import { isTransientSyncFailure, retryTransientSync } from "../src/retry.js";

// The transient signatures below are the ones observed live on
// 2026-12-01 against the public Preview (testnet) RPC: three sync
// attempts died inside WalletFacade start-up when the node
// WebSocket dropped, while the indexer HTTP path stayed up.
const OBSERVED_RPC_DROP = new SyncError(
  "Preview (testnet) sync failed: disconnected from wss://rpc.preview.midnight.network/: 1000:: Normal Closure",
);
const OBSERVED_WS_NOT_CONNECTED = new SyncError(
  "Preview (testnet) sync failed: FATAL: Unable to initialize the API: WebSocket is not connected",
);

describe("isTransientSyncFailure", () => {
  it("treats the observed Preview RPC WebSocket drops as transient", () => {
    expect(isTransientSyncFailure(OBSERVED_RPC_DROP)).toBe(true);
    expect(isTransientSyncFailure(OBSERVED_WS_NOT_CONNECTED)).toBe(true);
    expect(isTransientSyncFailure({ _tag: "Wallet.Sync" })).toBe(true);
    expect(isTransientSyncFailure(new Error("read ECONNRESET"))).toBe(true);
  });

  it("never retries terminal sync states, gates, or key errors", () => {
    expect(
      isTransientSyncFailure(
        new SyncError("Preview (testnet) sync timed out after 180000ms with no wallet state yet."),
      ),
    ).toBe(false);
    expect(isTransientSyncFailure(new SyncError("Preview (testnet) sync was cancelled."))).toBe(
      false,
    );
    expect(isTransientSyncFailure(new MainnetGatedError("sync"))).toBe(false);
    expect(isTransientSyncFailure(new MnemonicError("bad word"))).toBe(false);
    expect(isTransientSyncFailure(new Error("something entirely different"))).toBe(false);
    expect(isTransientSyncFailure("disconnected")).toBe(false);
  });
});

describe("retryTransientSync", () => {
  const noSleep = () => Promise.resolve();

  it("returns the first success without retrying", async () => {
    const fn = vi.fn(async () => "ok");
    await expect(retryTransientSync(fn, { sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a transient failure and then succeeds", async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(OBSERVED_RPC_DROP)
      .mockResolvedValueOnce("ok");
    await expect(retryTransientSync(fn, { sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("stops at maxAttempts and rethrows the last failure unchanged", async () => {
    const fn = vi.fn(async (): Promise<string> => {
      throw OBSERVED_WS_NOT_CONNECTED;
    });
    await expect(retryTransientSync(fn, { maxAttempts: 3, sleep: noSleep })).rejects.toBe(
      OBSERVED_WS_NOT_CONNECTED,
    );
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry a non-transient failure", async () => {
    const timeout = new SyncError("Preview (testnet) sync timed out after 1ms.");
    const fn = vi.fn(async (): Promise<string> => {
      throw timeout;
    });
    await expect(retryTransientSync(fn, { sleep: noSleep })).rejects.toBe(timeout);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("honours a shouldRetry veto (e.g. the overall time budget is spent)", async () => {
    const fn = vi.fn(async (): Promise<string> => {
      throw OBSERVED_RPC_DROP;
    });
    await expect(
      retryTransientSync(fn, { sleep: noSleep, shouldRetry: () => false }),
    ).rejects.toBe(OBSERVED_RPC_DROP);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not retry once the signal is aborted", async () => {
    const controller = new AbortController();
    const fn = vi.fn(async (): Promise<string> => {
      controller.abort();
      throw OBSERVED_RPC_DROP;
    });
    await expect(
      retryTransientSync(fn, { sleep: noSleep, signal: controller.signal }),
    ).rejects.toBe(OBSERVED_RPC_DROP);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
