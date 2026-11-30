import { nativeToken } from "@midnightntwrk/ledger-v9";
import { type PreviewActivityEntry, summarizePreviewActivity } from "./preview-activity.js";
import { summarizeDustStatus } from "./dust-status.js";
import { formatNetworkLabel } from "./networks.js";

/** Native unshielded tNIGHT / NIGHT colour: 32 zero bytes. */
const NIGHT_RAW = nativeToken().raw.toLowerCase();

export type SyncProgressSnapshot = {
  appliedIndex: string;
  highestIndex: string;
  highestRelevantIndex: string;
  highestRelevantWalletIndex: string;
  isConnected: boolean;
};

export type TokenBalance = {
  tokenType: string;
  amount: string;
  /** True when this is the native unshielded NIGHT / tNIGHT colour. */
  isNight: boolean;
};

export type DustBalance = {
  amount: string;
  coinCount: number;
  registration: "registered" | "unregistered" | "mixed" | "no-night";
  registeredNightCount: number;
  unregisteredNightCount: number;
  generation: {
    generatedNow: string;
    maxCap: string;
    rate: string | null;
    maxCapReachedAt: string | null;
    etaToCapSeconds: number | null;
    percentToCap: number | null;
  } | null;
};

/**
 * JSON-safe balance snapshot from a Preview (testnet) facade sync.
 * Amounts are ledger subunits as decimal strings — Shade does not
 * assume a display decimal count.
 */
export type WalletBalances = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  source: "preview-indexer";
  /** True only when the facade reported all three wallets as synced. */
  synced: boolean;
  asOf: string;
  unshielded: { tokens: TokenBalance[] };
  shielded: { tokens: TokenBalance[] };
  dust: DustBalance;
  progress: {
    unshielded: SyncProgressSnapshot | null;
    shielded: SyncProgressSnapshot | null;
    dust: SyncProgressSnapshot | null;
  };
  /** Recent Preview (testnet) transactions recorded by the facade during this sync. */
  activity: PreviewActivityEntry[];
};

export type ProgressLike = {
  appliedIndex?: bigint | number | string;
  appliedId?: bigint | number | string;
  highestIndex?: bigint | number | string;
  highestTransactionId?: bigint | number | string;
  highestRelevantIndex?: bigint | number | string;
  highestRelevantWalletIndex?: bigint | number | string;
  isConnected?: boolean;
};

/** Plain, testable view of one wallet's balances and optional sync progress. */
export type WalletBalanceView = {
  balances?: Record<string, bigint | number | string>;
  progress?: ProgressLike | null;
};

export type DustBalanceView = {
  balance: (now: Date) => bigint | number | string;
  totalCoins?: readonly unknown[];
  progress?: ProgressLike | null;
};

export type NightCoinView = {
  utxo?: { type?: unknown; tokenType?: unknown; value?: unknown };
  meta?: { ctime?: Date; registeredForDustGeneration?: boolean };
  type?: unknown;
  tokenType?: unknown;
  value?: unknown;
  ctime?: Date;
  registeredForDustGeneration?: boolean;
};

export type BalanceSnapshotInput = {
  isSynced?: boolean;
  unshielded?: WalletBalanceView & { availableCoins?: readonly NightCoinView[] };
  shielded?: WalletBalanceView;
  dust?: DustBalanceView;
  estimateDustGeneration?: (
    coins: import("./dust-status.js").DustNightUtxo[],
    now: Date,
  ) => readonly import("./dust-status.js").DustGenerationRow[];
  historyEntries?: readonly import("./preview-activity.js").WalletHistoryEntryLike[];
};

export const PREVIEW_BALANCES_LABEL = formatNetworkLabel("preview") as "Preview (testnet)";

/**
 * True when a token-type key is the native unshielded NIGHT colour.
 * The facade may key balances by the raw 32-byte hex, or by a tagged
 * form that still contains that hex.
 */
export function isNightTokenType(tokenType: string): boolean {
  const value = tokenType.trim().toLowerCase();
  if (value === NIGHT_RAW) return true;
  if (value.includes(NIGHT_RAW)) return true;
  try {
    const parsed = JSON.parse(tokenType) as { tag?: string; raw?: string };
    return parsed.tag === "unshielded" && (parsed.raw ?? "").toLowerCase() === NIGHT_RAW;
  } catch {
    return false;
  }
}

export function summarizeBalances(
  input: BalanceSnapshotInput,
  options: { now?: Date } = {},
): WalletBalances {
  const now = options.now ?? new Date();
  const unshieldedTokens = tokenList(input.unshielded?.balances);
  const shieldedTokens = tokenList(input.shielded?.balances);
  const dustAmount = input.dust ? String(input.dust.balance(now)) : "0";
  const coinCount = input.dust?.totalCoins?.length ?? 0;
  const dustStatus = summarizeDustStatus({
    nightCoins: input.unshielded?.availableCoins ?? [],
    spendable: dustAmount,
    walletCoinCount: coinCount,
    now,
    ...(input.estimateDustGeneration ? { estimate: input.estimateDustGeneration } : {}),
  });

  return {
    networkId: "preview",
    networkLabel: PREVIEW_BALANCES_LABEL,
    kind: "testnet",
    source: "preview-indexer",
    synced: input.isSynced === true,
    asOf: now.toISOString(),
    unshielded: { tokens: unshieldedTokens },
    shielded: { tokens: shieldedTokens },
    dust: {
      amount: dustAmount,
      coinCount,
      registration: dustStatus.registration,
      registeredNightCount: dustStatus.registeredNightCount,
      unregisteredNightCount: dustStatus.unregisteredNightCount,
      generation: dustStatus.generation,
    },
    progress: {
      unshielded: snapshotProgress(input.unshielded?.progress),
      shielded: snapshotProgress(input.shielded?.progress),
      dust: snapshotProgress(input.dust?.progress),
    },
    activity: summarizePreviewActivity(input.historyEntries ?? []),
  };
}

export function nightAmount(tokens: readonly TokenBalance[]): string {
  const night = tokens.find((token) => token.isNight);
  return night?.amount ?? "0";
}

export function formatSubunits(amount: string): string {
  try {
    return BigInt(amount).toLocaleString("en-US");
  } catch {
    return amount;
  }
}

/** Official faucet "5000 tNight" arrived as 5_000_000_000 ledger subunits. */
export const NIGHT_DECIMALS = 6;
export const NIGHT_SUBUNITS_PER_UNIT = 1_000_000n;

/**
 * Parse a tNIGHT amount typed by a user ("1", "0.5", "1.25") into ledger
 * subunits. At most six decimal places. Refuses non-numeric input.
 */
export function parseNightAmount(input: string): bigint {
  const trimmed = input.trim().replace(/,/g, "");
  if (!trimmed) {
    throw new Error("Enter a tNIGHT amount.");
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error("The tNIGHT amount must be a non-negative number.");
  }
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > NIGHT_DECIMALS) {
    throw new Error(`tNIGHT amounts can have at most ${NIGHT_DECIMALS} decimal places.`);
  }
  const fracPadded = (frac + "0".repeat(NIGHT_DECIMALS)).slice(0, NIGHT_DECIMALS);
  const subunits = BigInt(whole || "0") * NIGHT_SUBUNITS_PER_UNIT + BigInt(fracPadded || "0");
  if (subunits <= 0n) {
    throw new Error("The send amount must be greater than zero.");
  }
  return subunits;
}

/** Format ledger subunits as a tNIGHT quantity, without trailing zeros. */
export function formatNightAmount(subunits: string | bigint): string {
  const value = typeof subunits === "bigint" ? subunits : BigInt(subunits);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / NIGHT_SUBUNITS_PER_UNIT;
  const frac = (abs % NIGHT_SUBUNITS_PER_UNIT).toString().padStart(NIGHT_DECIMALS, "0").replace(/0+$/, "");
  const body = frac ? `${whole.toLocaleString("en-US")}.${frac}` : whole.toLocaleString("en-US");
  return `${negative ? "-" : ""}${body} tNIGHT`;
}

function tokenList(
  balances: Record<string, bigint | number | string> | undefined,
): TokenBalance[] {
  if (!balances) return [];
  return Object.entries(balances)
    .map(([tokenType, amount]) => ({
      tokenType,
      amount: String(amount),
      isNight: isNightTokenType(tokenType),
    }))
    .sort((a, b) => Number(b.isNight) - Number(a.isNight) || a.tokenType.localeCompare(b.tokenType));
}

export function snapshotProgress(progress: ProgressLike | null | undefined): SyncProgressSnapshot | null {
  if (!progress) return null;
  const applied = progress.appliedIndex ?? progress.appliedId;
  const highest = progress.highestIndex ?? progress.highestTransactionId;
  if (applied == null && highest == null) return null;
  return {
    appliedIndex: String(applied ?? "0"),
    highestIndex: String(highest ?? "0"),
    highestRelevantIndex: String(progress.highestRelevantIndex ?? "0"),
    highestRelevantWalletIndex: String(progress.highestRelevantWalletIndex ?? "0"),
    isConnected: progress.isConnected === true,
  };
}
