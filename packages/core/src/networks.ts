import { MainnetGatedError, NetworkError } from "./errors.js";

/**
 * Midnight network ids, plus Shade's offline `simulated` mode.
 * `simulated` is not a Midnight network and must never be labelled as one.
 */
export type MidnightNetworkId = "undeployed" | "preview" | "preprod" | "mainnet";
export type ShadeNetworkId = MidnightNetworkId | "simulated";

/** Honest user-facing kind, as required by this repo's labelling rules. */
export type NetworkKind = "local" | "testnet" | "mainnet" | "simulated";

export type WalletAction = "view-catalog" | "sync" | "sign" | "broadcast";

export type AddressKind = "unshielded" | "shielded" | "dust";

export type NetworkEndpoints = {
  nodeRpc: string;
  nodeWs: string;
  indexerHttp: string;
  indexerWs: string;
};

export type NetworkDefinition = {
  id: ShadeNetworkId;
  /** Display name, e.g. "Preview". */
  name: string;
  kind: NetworkKind;
  /**
   * Official bech32m HRP prefixes (without the `1` separator).
   * `simulated` has none — it is not a chain.
   */
  prefixes: { unshielded: string; shielded: string; dust: string } | null;
  endpoints: NetworkEndpoints | null;
  /**
   * Public Preprod and Mainnet RPC/indexer are served by Blockfrost
   * and need a per-network project token at runtime. Never commit one.
   */
  requiresBlockfrostToken: boolean;
  faucetUrl: string | null;
  explorers: readonly string[];
  /**
   * Sync, sign, and broadcast are refused while this is true.
   * Mainnet starts gated; simulated has no chain to talk to.
   */
  gated: boolean;
};

const PREVIEW_EXPLORERS = [
  "https://preview.midnightexplorer.com/",
  "https://midnight-preview.subscan.io/",
  "https://explorer.1am.xyz/?network=preview",
] as const;

export const NETWORKS: Record<ShadeNetworkId, NetworkDefinition> = {
  undeployed: {
    id: "undeployed",
    name: "Undeployed",
    kind: "local",
    prefixes: {
      unshielded: "mn_addr_undeployed",
      shielded: "mn_shield-addr_undeployed",
      dust: "mn_dust_undeployed",
    },
    endpoints: {
      nodeRpc: "http://localhost:9944",
      nodeWs: "ws://localhost:9944",
      indexerHttp: "http://localhost:8088/api/v4/graphql",
      indexerWs: "ws://localhost:8088/api/v4/graphql/ws",
    },
    requiresBlockfrostToken: false,
    faucetUrl: null,
    explorers: [],
    gated: false,
  },
  preview: {
    id: "preview",
    name: "Preview",
    kind: "testnet",
    prefixes: {
      unshielded: "mn_addr_preview",
      shielded: "mn_shield-addr_preview",
      dust: "mn_dust_preview",
    },
    endpoints: {
      nodeRpc: "https://rpc.preview.midnight.network",
      nodeWs: "wss://rpc.preview.midnight.network",
      indexerHttp: "https://indexer.preview.midnight.network/api/v4/graphql",
      indexerWs: "wss://indexer.preview.midnight.network/api/v4/graphql/ws",
    },
    requiresBlockfrostToken: false,
    faucetUrl: "https://faucet.preview.midnight.network/",
    explorers: PREVIEW_EXPLORERS,
    gated: false,
  },
  preprod: {
    id: "preprod",
    name: "Preprod",
    kind: "testnet",
    prefixes: {
      unshielded: "mn_addr_preprod",
      shielded: "mn_shield-addr_preprod",
      dust: "mn_dust_preprod",
    },
    endpoints: {
      nodeRpc: "https://rpc.midnight-preprod.blockfrost.io",
      nodeWs: "wss://rpc.midnight-preprod.blockfrost.io",
      indexerHttp: "https://midnight-preprod.blockfrost.io/api/v0",
      indexerWs: "wss://midnight-preprod.blockfrost.io/api/v0/ws",
    },
    requiresBlockfrostToken: true,
    faucetUrl: "https://midnight-tmnight-preprod.nethermind.dev/",
    explorers: [],
    gated: false,
  },
  mainnet: {
    id: "mainnet",
    name: "Mainnet",
    kind: "mainnet",
    prefixes: {
      unshielded: "mn_addr",
      shielded: "mn_shield-addr",
      dust: "mn_dust",
    },
    endpoints: {
      nodeRpc: "https://rpc.midnight-mainnet.blockfrost.io",
      nodeWs: "wss://rpc.midnight-mainnet.blockfrost.io",
      indexerHttp: "https://midnight-mainnet.blockfrost.io/api/v0",
      indexerWs: "wss://midnight-mainnet.blockfrost.io/api/v0/ws",
    },
    requiresBlockfrostToken: true,
    faucetUrl: null,
    explorers: [],
    gated: true,
  },
  simulated: {
    id: "simulated",
    name: "Simulated",
    kind: "simulated",
    prefixes: null,
    endpoints: null,
    requiresBlockfrostToken: false,
    faucetUrl: null,
    explorers: [],
    gated: false,
  },
};

/** Default public network for development. Always labelled testnet. */
export const DEFAULT_NETWORK_ID: ShadeNetworkId = "preview";

export function getNetwork(id: ShadeNetworkId): NetworkDefinition {
  const network = NETWORKS[id];
  if (!network) {
    throw new NetworkError(`Unknown network: ${String(id)}`);
  }
  return network;
}

/** e.g. "Preview (testnet)", "Mainnet (gated)", "Simulated (simulated)". */
export function formatNetworkLabel(id: ShadeNetworkId): string {
  const network = getNetwork(id);
  if (network.id === "mainnet" && network.gated) {
    return `${network.name} (gated)`;
  }
  return `${network.name} (${network.kind})`;
}

export function isMainnet(id: ShadeNetworkId): boolean {
  return id === "mainnet";
}

/**
 * Viewing the catalog (names, prefixes, docs URLs) is always allowed,
 * including for mainnet, so the gate is visible. Sync, sign, and
 * broadcast against mainnet are refused. Simulated has no chain, so
 * sync / sign / broadcast are refused there too.
 */
export function assertActionAllowed(id: ShadeNetworkId, action: WalletAction): void {
  const network = getNetwork(id);
  if (action === "view-catalog") {
    return;
  }
  if (network.id === "mainnet" || network.gated) {
    throw new MainnetGatedError(action);
  }
  if (network.id === "simulated") {
    throw new NetworkError(
      `${action} is not available on Simulated (simulated): this mode is offline and is not a Midnight network.`,
    );
  }
}

const BLOCKFROST_HINT: Record<"preprod" | "mainnet", string> = {
  preprod: "nightpreprod",
  mainnet: "nightmainnet",
};

export type PreparedEndpoints = NetworkEndpoints & {
  networkId: ShadeNetworkId;
  label: string;
  kind: NetworkKind;
};

/**
 * Returns usable endpoints for a non-gated chain network.
 * Never returns a mainnet client configuration.
 * For Preprod, `blockfrostProjectId` is required and is appended as
 * `?project_id=`. The token is not logged and must not be committed.
 */
export function prepareEndpoints(
  id: ShadeNetworkId,
  options: { blockfrostProjectId?: string } = {},
): PreparedEndpoints {
  assertActionAllowed(id, "sync");
  const network = getNetwork(id);
  if (!network.endpoints) {
    throw new NetworkError(`No endpoints are defined for ${formatNetworkLabel(id)}.`);
  }

  let endpoints = network.endpoints;
  if (network.requiresBlockfrostToken) {
    const token = options.blockfrostProjectId?.trim() ?? "";
    if (!token) {
      throw new NetworkError(
        `${formatNetworkLabel(id)} needs a Blockfrost project token supplied at runtime. Shade does not sign up for Blockfrost and will not commit a token.`,
      );
    }
    const expected = id === "preprod" || id === "mainnet" ? BLOCKFROST_HINT[id] : undefined;
    if (expected && !token.startsWith(expected)) {
      throw new NetworkError(
        `${formatNetworkLabel(id)} requires a Blockfrost token for that network (expected prefix "${expected}").`,
      );
    }
    endpoints = {
      nodeRpc: withProjectId(endpoints.nodeRpc, token),
      nodeWs: withProjectId(endpoints.nodeWs, token),
      indexerHttp: withProjectId(endpoints.indexerHttp, token),
      indexerWs: withProjectId(endpoints.indexerWs, token),
    };
  }

  return {
    ...endpoints,
    networkId: network.id,
    label: formatNetworkLabel(network.id),
    kind: network.kind,
  };
}

function withProjectId(url: string, projectId: string): string {
  const u = new URL(url);
  u.searchParams.set("project_id", projectId);
  return u.toString();
}
