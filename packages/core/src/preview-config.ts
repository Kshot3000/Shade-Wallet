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
};

/**
 * Preview (testnet) facade settings: public Midnight-hosted indexer
 * and RPC (no account, no token), proof server on :6301, never :6300.
 */
export function buildPreviewSyncConfig(
  options: { proofServerUrl?: string } = {},
): PreviewSyncConfig {
  const endpoints = prepareEndpoints(DEFAULT_NETWORK_ID);
  if (endpoints.networkId !== "preview") {
    throw new NetworkError("Preview sync is only available on Preview (testnet).");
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
  options: { fetch?: FetchLike } = {},
): Promise<PreviewChainHead> {
  const endpoints = prepareEndpoints("preview");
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
