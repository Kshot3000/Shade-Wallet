import { IndexerError } from "./errors.js";
import {
  prepareEndpoints,
  type PreparedEndpoints,
  type ShadeNetworkId,
} from "./networks.js";

/**
 * Phase 2, slice 1 — a minimal, typed client for the Midnight
 * indexer GraphQL API (v4).
 *
 * This client only reads public chain data (blocks). It does NOT
 * sync a wallet, does NOT compute shielded / DUST balances, and
 * never sees keys or seeds. Wallet balance sync via the Wallet SDK
 * facade is a later Phase 2 slice.
 *
 * Network gating is inherited from `prepareEndpoints`: mainnet and
 * simulated are refused, and Preprod requires a runtime Blockfrost
 * token. The default network is Preview (testnet).
 *
 * Schema reference: `indexer-api/graphql/schema-v4.graphql` in
 * midnightntwrk/midnight-indexer (indexer 4.4.101, the pin in
 * docs/STACK.md) and the official Indexer API v4 docs. A query with
 * no offset returns the latest block.
 */

export type IndexerBlock = {
  hash: string;
  height: number;
  /** Unix timestamp in milliseconds, as served by the indexer. */
  timestamp: number;
  protocolVersion: number;
};

export type IndexerFetch = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export type IndexerClient = {
  readonly networkId: ShadeNetworkId;
  readonly label: string;
  readonly indexerHttp: string;
  /** Latest block on the network, read live from the indexer. */
  getLatestBlock: () => Promise<IndexerBlock>;
  /** One block by height, or null when the indexer has no such block. */
  getBlockByHeight: (height: number) => Promise<IndexerBlock | null>;
};

const LATEST_BLOCK_QUERY = `query ShadeLatestBlock {
  block {
    hash
    height
    timestamp
    protocolVersion
  }
}`;

const BLOCK_BY_HEIGHT_QUERY = `query ShadeBlockByHeight($height: Int!) {
  block(offset: { height: $height }) {
    hash
    height
    timestamp
    protocolVersion
  }
}`;

export function createIndexerClient(
  networkId: ShadeNetworkId = "preview",
  options: { blockfrostProjectId?: string; fetchFn?: IndexerFetch } = {},
): IndexerClient {
  const endpoints: PreparedEndpoints = prepareEndpoints(
    networkId,
    options.blockfrostProjectId === undefined
      ? {}
      : { blockfrostProjectId: options.blockfrostProjectId },
  );
  const fetchFn: IndexerFetch =
    options.fetchFn ?? ((input, init) => fetch(input, init));

  async function queryBlock(
    query: string,
    variables: Record<string, unknown> | undefined,
    allowNull: boolean,
  ): Promise<IndexerBlock | null> {
    let response: Awaited<ReturnType<IndexerFetch>>;
    try {
      response = await fetchFn(endpoints.indexerHttp, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          variables === undefined ? { query } : { query, variables },
        ),
      });
    } catch {
      throw new IndexerError(
        `Could not reach the ${endpoints.label} indexer at ${endpoints.indexerHttp}.`,
      );
    }
    if (!response.ok) {
      throw new IndexerError(
        `The ${endpoints.label} indexer answered HTTP ${response.status}.`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new IndexerError(
        `The ${endpoints.label} indexer returned a non-JSON response.`,
      );
    }
    return parseBlockPayload(payload, endpoints.label, allowNull);
  }

  return {
    networkId: endpoints.networkId,
    label: endpoints.label,
    indexerHttp: endpoints.indexerHttp,
    async getLatestBlock() {
      const block = await queryBlock(LATEST_BLOCK_QUERY, undefined, false);
      // allowNull=false above throws instead of returning null.
      return block as IndexerBlock;
    },
    async getBlockByHeight(height: number) {
      if (!Number.isSafeInteger(height) || height < 0) {
        throw new IndexerError(
          `Block height must be a non-negative integer, got ${String(height)}.`,
        );
      }
      return queryBlock(BLOCK_BY_HEIGHT_QUERY, { height }, true);
    },
  };
}

function parseBlockPayload(
  payload: unknown,
  label: string,
  allowNull: boolean,
): IndexerBlock | null {
  if (!isRecord(payload)) {
    throw new IndexerError(`The ${label} indexer returned a malformed response.`);
  }
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const first: unknown = payload.errors[0];
    const message =
      isRecord(first) && typeof first.message === "string"
        ? first.message
        : "unknown GraphQL error";
    throw new IndexerError(`The ${label} indexer returned an error: ${message}`);
  }
  if (!isRecord(payload.data) || !("block" in payload.data)) {
    throw new IndexerError(`The ${label} indexer response is missing data.block.`);
  }
  const block: unknown = payload.data.block;
  if (block === null) {
    if (allowNull) {
      return null;
    }
    throw new IndexerError(`The ${label} indexer returned no block.`);
  }
  if (
    !isRecord(block) ||
    typeof block.hash !== "string" ||
    block.hash.length === 0 ||
    !isNonNegativeInteger(block.height) ||
    !isNonNegativeInteger(block.timestamp) ||
    !isNonNegativeInteger(block.protocolVersion)
  ) {
    throw new IndexerError(`The ${label} indexer returned a malformed block.`);
  }
  return {
    hash: block.hash,
    height: block.height,
    timestamp: block.timestamp,
    protocolVersion: block.protocolVersion,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
