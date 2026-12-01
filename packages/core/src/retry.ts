import { SyncError } from "./errors.js";

/**
 * Bounded retry for transient Preview (testnet) connection failures.
 *
 * Why this exists: the public Preview node RPC
 * (`wss://rpc.preview.midnight.network`) intermittently drops its
 * WebSocket during WalletFacade start-up — observed 2026-12-01 in
 * three separate sync attempts, each dying inside the Polkadot API
 * init (`FATAL: Unable to initialize the API: WebSocket is not
 * connected` / `disconnected ... 1000:: Normal Closure`) minutes
 * into an otherwise healthy run, while the indexer HTTP path stayed
 * up. A single-attempt sync turns that flakiness into a failed
 * wallet refresh, so the sync path retries connection-shaped
 * failures a bounded number of times inside the caller's overall
 * time budget.
 *
 * Only connection-shaped failures are transient. Timeouts,
 * cancellations, gate refusals (mainnet, proof-server port), and
 * key/vault errors are never retried — retrying them would either
 * hide a real state (a timed-out sync that already observed wallet
 * state returns a partial snapshot instead of throwing) or repeat a
 * refusal.
 */

const TRANSIENT_MESSAGE_PATTERNS: readonly RegExp[] = [
  /disconnected/i,
  /web ?socket/i,
  /not connected/i,
  /unable to initialize the api/i,
  /wallet\.sync/i,
  /econnreset/i,
  /econnrefused/i,
  /socket hang up/i,
  /connection (closed|reset|refused)/i,
];

const NEVER_RETRY_MESSAGE_PATTERNS: readonly RegExp[] = [
  /timed out/i,
  /cancelled/i,
  /canceled/i,
  /gated/i,
  /mainnet/i,
  /6300/,
];

function errorText(err: unknown): string {
  if (err instanceof Error) {
    const tag = (err as { _tag?: unknown })._tag;
    return `${err.name}: ${err.message}${typeof tag === "string" ? ` ${tag}` : ""}`;
  }
  if (typeof err === "object" && err !== null) {
    const tag = (err as { _tag?: unknown })._tag;
    if (typeof tag === "string") return tag;
  }
  return String(err);
}

/**
 * True only for the connection-shaped failures the Preview sync
 * path can recover from by starting the facade again. Conservative
 * by design: an unrecognised failure is not transient.
 */
export function isTransientSyncFailure(err: unknown): boolean {
  if (err instanceof SyncError) {
    // SyncError is how the sync path reports its own terminal
    // states (timeout, cancellation) as well as wrapped facade
    // failures, so the message decides — with the terminal
    // patterns checked first.
    const text = errorText(err);
    if (NEVER_RETRY_MESSAGE_PATTERNS.some((pattern) => pattern.test(text))) {
      return false;
    }
    return TRANSIENT_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
  }
  if (err instanceof Error) {
    // Typed non-sync errors (network gates, mnemonic, vault,
    // derivation, proof-server) are decisions, not weather.
    if (err.name !== "Error") return false;
    const text = errorText(err);
    if (NEVER_RETRY_MESSAGE_PATTERNS.some((pattern) => pattern.test(text))) {
      return false;
    }
    return TRANSIENT_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
  }
  // Facade sync failures can surface as plain tagged objects
  // (Effect-style causes, e.g. `_tag: "Wallet.Sync"`). Bare strings
  // or other primitives carry no structure to trust — not transient.
  if (typeof err !== "object" || err === null) return false;
  const text = errorText(err);
  if (NEVER_RETRY_MESSAGE_PATTERNS.some((pattern) => pattern.test(text))) {
    return false;
  }
  return TRANSIENT_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
}

export type TransientRetryOptions = {
  /** Total attempts, including the first. At least 1. */
  maxAttempts?: number;
  /** Delay between attempts. */
  delayMs?: number;
  signal?: AbortSignal;
  /** Extra veto: return false to stop retrying this failure. */
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  onRetry?: (err: unknown, attempt: number) => void;
  /** Injectable for tests; defaults to an abort-aware timer. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SyncError("Preview (testnet) sync was cancelled."));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new SyncError("Preview (testnet) sync was cancelled."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Run `fn` until it succeeds, throws a non-transient failure, or
 * the attempt budget is spent. The last failure is rethrown
 * unchanged so callers keep the original error surface.
 */
export async function retryTransientSync<T>(
  fn: (attempt: number) => Promise<T>,
  options: TransientRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? 3));
  const delayMs = Math.max(0, options.delayMs ?? 5_000);
  const sleep = options.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      return await fn(attempt);
    } catch (err) {
      if (
        attempt >= maxAttempts ||
        options.signal?.aborted ||
        !isTransientSyncFailure(err) ||
        (options.shouldRetry && !options.shouldRetry(err, attempt))
      ) {
        throw err;
      }
      options.onRetry?.(err, attempt);
      await sleep(delayMs, options.signal);
    }
  }
}
