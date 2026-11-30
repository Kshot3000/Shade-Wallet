import { formatNetworkLabel } from "./networks.js";

export type PreviewActivityEntry = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  hash: string;
  identifiers: string[];
  status: string | null;
  lifecycle: "pending" | "finalized" | "rejected" | "unknown";
  timestamp: string | null;
  blockHeight: number | null;
  blockHash: string | null;
  fees: string | null;
  unshieldedCreated: string | null;
  unshieldedSpent: string | null;
};

export type WalletHistoryEntryLike = {
  hash?: unknown;
  identifiers?: readonly unknown[] | undefined;
  status?: unknown;
  timestamp?: Date | string | null | undefined;
  fees?: bigint | number | string | null | undefined;
  lifecycle?: {
    status?: unknown;
    finalizedBlock?: {
      hash?: unknown;
      height?: unknown;
      timestamp?: Date | string | null | undefined;
    } | undefined;
  } | undefined;
  unshielded?: {
    createdUtxos?: readonly { value?: bigint | number | string }[] | undefined;
    spentUtxos?: readonly { value?: bigint | number | string }[] | undefined;
  } | undefined;
};

/** JSON-safe activity rows from facade transaction history (Preview testnet). */
export function summarizePreviewActivity(
  entries: readonly WalletHistoryEntryLike[],
  options: { limit?: number } = {},
): PreviewActivityEntry[] {
  const limit = options.limit ?? 20;
  const rows = entries.map(mapEntry).sort((a, b) => {
    const at = a.timestamp ? Date.parse(a.timestamp) : 0;
    const bt = b.timestamp ? Date.parse(b.timestamp) : 0;
    return bt - at;
  });
  return rows.slice(0, limit);
}

function mapEntry(entry: WalletHistoryEntryLike): PreviewActivityEntry {
  const lifecycleRaw = String(entry.lifecycle?.status ?? "unknown");
  const lifecycle =
    lifecycleRaw === "pending" || lifecycleRaw === "finalized" || lifecycleRaw === "rejected"
      ? lifecycleRaw
      : "unknown";
  const block = entry.lifecycle?.finalizedBlock;
  const timestamp =
    toIso(entry.timestamp) ??
    toIso(block?.timestamp ?? null);
  const created = sumValues(entry.unshielded?.createdUtxos);
  const spent = sumValues(entry.unshielded?.spentUtxos);
  const fees = entry.fees === undefined || entry.fees === null ? null : String(entry.fees);
  return {
    networkId: "preview",
    networkLabel: formatNetworkLabel("preview") as "Preview (testnet)",
    kind: "testnet",
    hash: String(entry.hash ?? ""),
    identifiers: (entry.identifiers ?? []).map((id) => String(id)),
    status: entry.status === undefined || entry.status === null ? null : String(entry.status),
    lifecycle,
    timestamp,
    blockHeight: typeof block?.height === "number" ? block.height : block?.height != null ? Number(block.height) : null,
    blockHash: block?.hash === undefined || block?.hash === null ? null : String(block.hash),
    fees,
    unshieldedCreated: created === 0n && !entry.unshielded?.createdUtxos?.length ? null : created.toString(),
    unshieldedSpent: spent === 0n && !entry.unshielded?.spentUtxos?.length ? null : spent.toString(),
  };
}

function sumValues(utxos: readonly { value?: bigint | number | string }[] | undefined): bigint {
  let total = 0n;
  for (const utxo of utxos ?? []) {
    if (utxo.value === undefined) continue;
    total += typeof utxo.value === "bigint" ? utxo.value : BigInt(String(utxo.value));
  }
  return total;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "string" && value) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }
  return null;
}
