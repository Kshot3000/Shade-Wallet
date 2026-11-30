import { nativeToken } from "@midnightntwrk/ledger-v9";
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

export type BalanceSnapshotInput = {
  isSynced?: boolean;
  unshielded?: WalletBalanceView;
  shielded?: WalletBalanceView;
  dust?: DustBalanceView;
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

  return {
    networkId: "preview",
    networkLabel: PREVIEW_BALANCES_LABEL,
    kind: "testnet",
    source: "preview-indexer",
    synced: input.isSynced === true,
    asOf: now.toISOString(),
    unshielded: { tokens: unshieldedTokens },
    shielded: { tokens: shieldedTokens },
    dust: { amount: dustAmount, coinCount },
    progress: {
      unshielded: snapshotProgress(input.unshielded?.progress),
      shielded: snapshotProgress(input.shielded?.progress),
      dust: snapshotProgress(input.dust?.progress),
    },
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
