import { NetworkError } from "./errors.js";
import {
  type PreparedEndpoints,
  DEFAULT_NETWORK_ID,
  formatNetworkLabel,
  prepareEndpoints,
} from "./networks.js";
import {
  SHADE_LOCAL_PROOF_SERVER_URL,
  resolveProofServerUrl,
} from "./proof-server.js";

export const DEFAULT_PREVIEW_SYNC_TIMEOUT_MS = 180_000;

/**
 * Official DustWallet switch used by midnight-examples. When true, a
 * fresh start searches for the ledger-v9 dust boundary and skips
 * ledger-v8 dust history. Best-effort: a chain born on ledger-v9, or
 * an indexer that cannot be searched, starts as it would without this
 * option. A fresh Preview (testnet) probe with this switch on
 * (2026-11-30, 7:27:44 AM America/Chicago) still showed spendable
 * DUST 0, zero dust coins, and highestIndex 0 — the same as the
 * default path — so Shade leaves this off by default. Callers can
 * opt in. Preview appears to be ledger-v9-native, which the official
 * docs say leaves the start unchanged.
 */
export const DEFAULT_PREVIEW_SKIP_LEDGER_V8_DUST_HISTORY = false;

export const PREVIEW_HOST_PERMISSIONS = [
  "https://indexer.preview.midnight.network/*",
  "wss://indexer.preview.midnight.network/*",
  "https://rpc.preview.midnight.network/*",
  "wss://rpc.preview.midnight.network/*",
] as const;

export type PreviewSyncConfig = {
  networkId: "preview";
  label: string;
  kind: "testnet";
  endpoints: PreparedEndpoints;
  indexerClientConnection: {
    indexerHttpUrl: string;
    indexerWsUrl: string;
  };
  relayURL: URL;
  nodeClientConnection: { nodeURL: string };
  provingServerUrl: URL;
  costParameters: { feeBlocksMargin: number };
  /** Official DustWallet skip of ledger-v8 dust history on a fresh start. */
  skipLedgerV8DustHistory: boolean;
};

/**
 * Preview (testnet) facade settings: public Midnight-hosted indexer
 * and RPC (no account, no token), proof server on :6301, never :6300.
 */
export type PreviewConfigOptions = {
  connection?: "local-node";
  proofServerUrl?: string;
  skipLedgerV8DustHistory?: boolean;
};

function previewEndpoints(connection: PreviewConfigOptions["connection"]): PreparedEndpoints {
  const preview = prepareEndpoints(DEFAULT_NETWORK_ID);
  if (connection !== "local-node") return preview;
  return {
    ...preview,
    nodeRpc: "http://127.0.0.1:9944",
    nodeWs: "ws://127.0.0.1:9944",
    indexerHttp: "http://127.0.0.1:8088/api/v4/graphql",
    indexerWs: "ws://127.0.0.1:8088/api/v4/graphql/ws",
  };
}

export function buildPreviewSyncConfig(
  options: PreviewConfigOptions = {},
): PreviewSyncConfig {
  const endpoints = previewEndpoints(options.connection);
  if (endpoints.networkId !== "preview") {
    throw new NetworkError("Preview sync is only available on Preview (testnet).");
  }
  if (options.connection === "local-node" && options.proofServerUrl !== undefined
    && options.proofServerUrl !== SHADE_LOCAL_PROOF_SERVER_URL) {
    throw new NetworkError("Local-node mode requires Shade’s loopback proof server.");
  }
  const proof = resolveProofServerUrl(options.proofServerUrl ?? SHADE_LOCAL_PROOF_SERVER_URL);
  return {
    networkId: "preview",
    label: formatNetworkLabel("preview"),
    kind: "testnet",
    endpoints,
    indexerClientConnection: {
      indexerHttpUrl: endpoints.indexerHttp,
      indexerWsUrl: endpoints.indexerWs,
    },
    relayURL: new URL(endpoints.nodeWs),
    nodeClientConnection: { nodeURL: endpoints.nodeWs },
    provingServerUrl: proof.url,
    costParameters: { feeBlocksMargin: 5 },
    skipLedgerV8DustHistory:
      options.skipLedgerV8DustHistory ?? DEFAULT_PREVIEW_SKIP_LEDGER_V8_DUST_HISTORY,
  };
}

/**
 * Facade configuration for Preview (testnet), including the official
 * `skipLedgerV8DustHistory` DustWallet switch. This does not set an
 * unpublished `dustTimelineStartProbe` cursor.
 */
export function previewFacadeConfiguration<TStorage>(
  config: PreviewSyncConfig,
  txHistoryStorage: TStorage,
) {
  return {
    networkId: config.networkId,
    indexerClientConnection: config.indexerClientConnection,
    relayURL: config.relayURL,
    nodeClientConnection: config.nodeClientConnection,
    provingServerUrl: config.provingServerUrl,
    costParameters: config.costParameters,
    txHistoryStorage,
    skipLedgerV8DustHistory: config.skipLedgerV8DustHistory,
  };
}

export type PreviewChainHead = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  height: number;
  hash: string;
  chain: string;
  indexerHttp: string;
  nodeRpc: string;
};

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

/**
 * Read-only chain-head check against the public Preview indexer and
 * RPC. No account, no token, no secrets.
 */
export async function readPreviewChainHead(
  options: Pick<PreviewConfigOptions, "connection"> & { fetch?: FetchLike } = {},
): Promise<PreviewChainHead> {
  const endpoints = previewEndpoints(options.connection);
  const fetchFn = options.fetch ?? globalThis.fetch;
  if (!fetchFn) {
    throw new NetworkError("fetch is not available to reach Preview (testnet).");
  }

  const indexerRes = await fetchFn(endpoints.indexerHttp, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: "{ block { height hash } }" }),
  });
  const indexerText = await indexerRes.text();
  if (!indexerRes.ok) {
    throw new NetworkError(`Preview (testnet) indexer returned HTTP ${indexerRes.status}.`);
  }
  const indexerJson = JSON.parse(indexerText) as {
    data?: { block?: { height?: number; hash?: string } };
    errors?: { message?: string }[];
  };
  const block = indexerJson.data?.block;
  if (indexerJson.errors?.length || block?.height == null || !block.hash) {
    throw new NetworkError("Preview (testnet) indexer did not return a block height.");
  }

  const rpcRes = await fetchFn(endpoints.nodeRpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "system_chain", params: [] }),
  });
  const rpcText = await rpcRes.text();
  if (!rpcRes.ok) {
    throw new NetworkError(`Preview (testnet) RPC returned HTTP ${rpcRes.status}.`);
  }
  const rpcJson = JSON.parse(rpcText) as { result?: string };
  const chain = rpcJson.result ?? "unknown";

  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "testnet",
    height: Number(block.height),
    hash: block.hash,
    chain,
    indexerHttp: endpoints.indexerHttp,
    nodeRpc: endpoints.nodeRpc,
  };
}
