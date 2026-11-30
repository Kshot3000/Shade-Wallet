import { NetworkError } from "./errors.js";
import { prepareEndpoints } from "./networks.js";

export type PreviewTxOutput = {
  owner: string;
  tokenType: string;
  value: string;
  outputIndex: number;
  registeredForDustGeneration: boolean;
  spent: boolean;
};

export type PreviewTransaction = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  identifier: string;
  hash: string;
  indexerId: number;
  protocolVersion: number;
  blockHeight: number;
  blockHash: string;
  /** Block time in America/Chicago terms are computed by callers; this is Unix ms. */
  blockTimestampMs: number;
  createdOutputs: PreviewTxOutput[];
  spentOutputs: PreviewTxOutput[];
};

const TX_QUERY = /* GraphQL */ `
  query ($offset: TransactionOffset!) {
    transactions(offset: $offset) {
      hash
      id
      protocolVersion
      block {
        height
        hash
        timestamp
      }
      unshieldedCreatedOutputs {
        owner
        tokenType
        value
        outputIndex
        registeredForDustGeneration
        spentAtTransaction {
          hash
        }
      }
      unshieldedSpentOutputs {
        owner
        tokenType
        value
        outputIndex
        registeredForDustGeneration
      }
    }
  }
`;

type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

type RawOutput = {
  owner?: string;
  tokenType?: string;
  value?: string;
  outputIndex?: number;
  registeredForDustGeneration?: boolean;
  spentAtTransaction?: { hash?: string } | null;
};

/**
 * Read-only Preview (testnet) indexer lookup by transaction identifier
 * or hash. No account, no token, no secrets.
 */
export async function lookupPreviewTransaction(
  idOrHash: string,
  options: { fetch?: FetchLike } = {},
): Promise<PreviewTransaction | null> {
  const identifier = idOrHash.trim().replace(/^0x/i, "");
  if (!/^[0-9a-f]+$/i.test(identifier)) {
    throw new NetworkError("A Preview (testnet) transaction id must be hex.");
  }
  const endpoints = prepareEndpoints("preview");
  const fetchFn = options.fetch ?? globalThis.fetch;
  if (!fetchFn) {
    throw new NetworkError("fetch is not available to reach Preview (testnet).");
  }

  const field = identifier.length === 64 ? "hash" : "identifier";
  const result = await query(fetchFn, endpoints.indexerHttp, { [field]: identifier });
  const tx = result[0];
  if (!tx) {
    if (field === "hash") {
      const retry = await query(fetchFn, endpoints.indexerHttp, { identifier });
      if (!retry[0]) return null;
      return normalize(identifier, retry[0]);
    }
    return null;
  }
  return normalize(identifier, tx);
}

async function query(
  fetchFn: FetchLike,
  url: string,
  offset: Record<string, string>,
): Promise<RawTx[]> {
  const response = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: TX_QUERY, variables: { offset } }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new NetworkError(`Preview (testnet) indexer returned HTTP ${response.status}.`);
  }
  const json = JSON.parse(text) as {
    data?: { transactions?: RawTx[] };
    errors?: { message?: string }[];
  };
  if (json.errors?.length && !json.data?.transactions) {
    throw new NetworkError(
      `Preview (testnet) indexer did not return a transaction: ${json.errors[0]?.message ?? "unknown error"}.`,
    );
  }
  return json.data?.transactions ?? [];
}

type RawTx = {
  hash?: string;
  id?: number;
  protocolVersion?: number;
  block?: { height?: number; hash?: string; timestamp?: number };
  unshieldedCreatedOutputs?: RawOutput[];
  unshieldedSpentOutputs?: RawOutput[];
};

function normalize(identifier: string, tx: RawTx): PreviewTransaction {
  if (!tx.hash || tx.id == null || tx.block?.height == null || !tx.block.hash || tx.block.timestamp == null) {
    throw new NetworkError("Preview (testnet) indexer returned an incomplete transaction.");
  }
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "testnet",
    identifier,
    hash: tx.hash,
    indexerId: tx.id,
    protocolVersion: tx.protocolVersion ?? 0,
    blockHeight: Number(tx.block.height),
    blockHash: tx.block.hash,
    blockTimestampMs: Number(tx.block.timestamp),
    createdOutputs: (tx.unshieldedCreatedOutputs ?? []).map((output) => mapOutput(output, true)),
    spentOutputs: (tx.unshieldedSpentOutputs ?? []).map((output) => mapOutput(output, false)),
  };
}

function mapOutput(output: RawOutput, created: boolean): PreviewTxOutput {
  return {
    owner: output.owner ?? "",
    tokenType: output.tokenType ?? "",
    value: output.value ?? "0",
    outputIndex: output.outputIndex ?? 0,
    registeredForDustGeneration: output.registeredForDustGeneration === true,
    spent: created ? Boolean(output.spentAtTransaction) : true,
  };
}

/**
 * Poll the Preview (testnet) indexer until `identifier` is included in
 * a block, or the timeout elapses.
 */
export async function waitForPreviewTransaction(
  identifier: string,
  options: { timeoutMs?: number; intervalMs?: number; fetch?: FetchLike } = {},
): Promise<PreviewTransaction> {
  const timeoutMs = options.timeoutMs ?? 180_000;
  const intervalMs = options.intervalMs ?? 4_000;
  const started = Date.now();
  let lastError: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const found = await lookupPreviewTransaction(
        identifier,
        options.fetch ? { fetch: options.fetch } : {},
      );
      if (found) return found;
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  const extra = lastError instanceof Error ? ` Last error: ${lastError.message}` : "";
  throw new NetworkError(
    `Preview (testnet) transaction ${identifier} was not found on the indexer within ${timeoutMs}ms.${extra}`,
  );
}
