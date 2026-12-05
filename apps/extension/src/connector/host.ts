// Service-worker code must stay free of the ledger WASM: import only the
// ledger-free core subpaths here (the root index pulls in ledger-v9).
import {
  type SerializedAPIError,
  ErrorCodes,
  assertConnectorNetwork,
  connectorErrorFromUnknown,
  createAPIError,
  previewConnectorConfiguration,
  serializeAPIError,
} from "@shade-wallet/core/connector";
import {
  type ConnectorTxMethod,
  type ConnectorTxSummary,
  type SimulatedConnectorProver,
  assertConnectorTxAllowed,
  connectorTxErrorFromUnknown,
  isConnectorProveMethod,
  isConnectorTxMethod,
  isUnsupportedConnectorSignMethod,
  summarizeConnectorTransaction,
  unsupportedConnectorSignRefusal,
} from "@shade-wallet/core/connector-tx";
import { formatNetworkLabel } from "@shade-wallet/core/networks";
import type { ConnectorAddresses, WalletBalances } from "@shade-wallet/core";

export type ConnectRequest = {
  kind: "connect";
  requestId: string;
  origin: string;
  networkId: "preview";
  networkLabel: string;
  createdAt: number;
};

export type TransactionRequest = {
  kind: "transaction";
  requestId: string;
  origin: string;
  networkId: "preview";
  networkLabel: string;
  method: ConnectorTxMethod;
  args: unknown[];
  summary: ConnectorTxSummary;
  createdAt: number;
};

export type PendingRequest = ConnectRequest | TransactionRequest;

export type ApprovedConnection = {
  origin: string;
  networkId: "preview";
  networkLabel: string;
  addresses: ConnectorAddresses;
  approvedAt: string;
};

export type ConnectDecision =
  | { ok: true; connection: ApprovedConnection }
  | { ok: false; error: SerializedAPIError };

export type RpcResult =
  | { ok: true; result: unknown }
  | { ok: false; error: SerializedAPIError };

const READ_METHODS = new Set([
  "getShieldedBalances",
  "getUnshieldedBalances",
  "getDustBalance",
  "getShieldedAddresses",
  "getUnshieldedAddress",
  "getDustAddress",
  "getTxHistory",
  "getConfiguration",
  "getConnectionStatus",
  "hintUsage",
]);

type PendingConnect = {
  request: ConnectRequest;
  resolve: (decision: ConnectDecision) => void;
  timer?: ReturnType<typeof setTimeout>;
};

type PendingTransaction = {
  request: TransactionRequest;
  resolve: (decision: RpcResult) => void;
  timer?: ReturnType<typeof setTimeout>;
};

export class ConnectorHost {
  #pendingConnect = new Map<string, PendingConnect>();
  #pendingTx = new Map<string, PendingTransaction>();
  #approved = new Map<string, ApprovedConnection>();
  #provingGrants = new Set<string>();
  #now: () => number;
  #id: () => string;
  #timeoutMs: number;
  #balances: () => WalletBalances | null;
  #prover: SimulatedConnectorProver | null;

  constructor(
    options: {
      now?: () => number;
      id?: () => string;
      timeoutMs?: number;
      balances?: () => WalletBalances | null;
      approvals?: readonly ApprovedConnection[];
      prover?: SimulatedConnectorProver;
    } = {},
  ) {
    this.#now = options.now ?? Date.now;
    this.#id = options.id ?? (() => crypto.randomUUID());
    this.#timeoutMs = options.timeoutMs ?? 5 * 60 * 1000;
    this.#balances = options.balances ?? (() => null);
    this.#prover = options.prover ?? null;
    for (const approval of options.approvals ?? []) {
      this.#approved.set(approval.origin, approval);
    }
  }

  setProver(prover: SimulatedConnectorProver | null): void {
    this.#prover = prover;
  }

  listApprovals(): ApprovedConnection[] {
    return [...this.#approved.values()];
  }

  approvalFor(origin: string): ApprovedConnection | null {
    return this.#approved.get(origin) ?? null;
  }

  hasProvingGrant(origin: string): boolean {
    return this.#provingGrants.has(origin);
  }

  loadApprovals(approvals: readonly ApprovedConnection[]): void {
    this.#approved.clear();
    this.#provingGrants.clear();
    for (const approval of approvals) this.#approved.set(approval.origin, approval);
  }

  setBalances(balances: () => WalletBalances | null): void {
    this.#balances = balances;
  }

  pendingRequest(requestId: string): PendingRequest | null {
    return this.#pendingConnect.get(requestId)?.request ?? this.#pendingTx.get(requestId)?.request ?? null;
  }

  /**
   * Starts an approval request. Networks Shade will not connect to
   * (including mainnet) are refused immediately, with no approval screen.
   */
  requestConnect(
    origin: string,
    networkId: string,
  ): { request: ConnectRequest | null; decision: Promise<ConnectDecision> } {
    try {
      assertConnectorNetwork(networkId);
    } catch (err) {
      return {
        request: null,
        decision: Promise.resolve({ ok: false, error: serializeAPIError(connectorErrorFromUnknown(err)) }),
      };
    }
    if (!origin || origin === "null" || origin === "file://") {
      return {
        request: null,
        decision: Promise.resolve({
          ok: false,
          error: serializeAPIError(
            createAPIError(ErrorCodes.InvalidRequest, "A DApp origin is required to connect."),
          ),
        }),
      };
    }
    const request: ConnectRequest = {
      kind: "connect",
      requestId: this.#id(),
      origin,
      networkId: "preview",
      networkLabel: formatNetworkLabel("preview"),
      createdAt: this.#now(),
    };
    const decision = new Promise<ConnectDecision>((resolve) => {
      const timer = setTimeout(() => {
        this.#settleConnect(
          request.requestId,
          {
            ok: false,
            error: serializeAPIError(
              createAPIError(ErrorCodes.Rejected, "The connection request timed out."),
            ),
          },
        );
      }, this.#timeoutMs);
      this.#pendingConnect.set(request.requestId, { request, resolve, timer });
    });
    return { request, decision };
  }

  /**
   * Starts a per-origin approval for balancing, proving, or submitting
   * a dapp-provided Preview (testnet) transaction. Mainnet destinations,
   * unknown methods, and disconnected origins are refused with no screen.
   */
  requestTransaction(
    origin: string,
    method: string,
    args: unknown[] = [],
  ): { request: TransactionRequest | null; decision: Promise<RpcResult> } {
    if (isUnsupportedConnectorSignMethod(method)) {
      return {
        request: null,
        decision: Promise.resolve({ ok: false, error: serializeAPIError(unsupportedConnectorSignRefusal(method)) }),
      };
    }
    try {
      assertConnectorTxAllowed(method, args);
    } catch (err) {
      return {
        request: null,
        decision: Promise.resolve({ ok: false, error: serializeAPIError(connectorTxErrorFromUnknown(err)) }),
      };
    }
    const approval = this.#approved.get(origin);
    if (!approval) {
      return {
        request: null,
        decision: Promise.resolve({
          ok: false,
          error: serializeAPIError(
            createAPIError(ErrorCodes.Disconnected, "The DApp is not connected to Shade Wallet."),
          ),
        }),
      };
    }
    const request: TransactionRequest = {
      kind: "transaction",
      requestId: this.#id(),
      origin,
      networkId: "preview",
      networkLabel: formatNetworkLabel("preview"),
      method,
      args,
      summary: summarizeConnectorTransaction(origin, method, args),
      createdAt: this.#now(),
    };
    const decision = new Promise<RpcResult>((resolve) => {
      const timer = setTimeout(() => {
        this.completeTransaction(request.requestId, {
          ok: false,
          error: serializeAPIError(
            createAPIError(ErrorCodes.Rejected, "The transaction request timed out."),
          ),
        });
      }, this.#timeoutMs);
      this.#pendingTx.set(request.requestId, { request, resolve, timer });
    });
    return { request, decision };
  }

  approve(requestId: string, addresses: ConnectorAddresses): ApprovedConnection {
    const pending = this.#pendingConnect.get(requestId);
    if (!pending) {
      throw new Error("No pending connection request.");
    }
    if (addresses.networkId !== "preview") {
      throw new Error("Only Preview (testnet) addresses can be approved.");
    }
    const connection: ApprovedConnection = {
      origin: pending.request.origin,
      networkId: "preview",
      networkLabel: formatNetworkLabel("preview"),
      addresses,
      approvedAt: new Date(this.#now()).toISOString(),
    };
    this.#approved.set(connection.origin, connection);
    this.#settleConnect(requestId, { ok: true, connection });
    return connection;
  }

  completeTransaction(requestId: string, result: RpcResult): void {
    const pending = this.#pendingTx.get(requestId);
    if (!pending) return;
    this.#pendingTx.delete(requestId);
    if (pending.timer) clearTimeout(pending.timer);
    if (result.ok && pending.request.method === "getProvingProvider") {
      this.#provingGrants.add(pending.request.origin);
    }
    pending.resolve(result);
  }

  reject(requestId: string, reason = "The user rejected the connection."): void {
    if (this.#pendingConnect.has(requestId)) {
      this.#settleConnect(requestId, {
        ok: false,
        error: serializeAPIError(createAPIError(ErrorCodes.Rejected, reason)),
      });
      return;
    }
    this.completeTransaction(requestId, {
      ok: false,
      error: serializeAPIError(
        createAPIError(
          ErrorCodes.Rejected,
          reason === "The user rejected the connection." ? "The user rejected the transaction." : reason,
        ),
      ),
    });
  }

  cancel(requestId: string): void {
    if (this.#pendingConnect.has(requestId)) {
      this.reject(requestId, "The connection request was closed.");
      return;
    }
    if (this.#pendingTx.has(requestId)) {
      this.reject(requestId, "The transaction request was closed.");
    }
  }

  revoke(origin: string): boolean {
    this.#provingGrants.delete(origin);
    return this.#approved.delete(origin);
  }

  dispatchRpc(origin: string, method: string, args: unknown[] = []): RpcResult {
    try {
      return this.#dispatchRpc(origin, method, args);
    } catch (err) {
      return { ok: false, error: serializeAPIError(connectorErrorFromUnknown(err)) };
    }
  }

  async dispatchProve(origin: string, method: string, args: unknown[] = []): Promise<RpcResult> {
    try {
      if (!isConnectorProveMethod(method)) {
        return {
          ok: false,
          error: serializeAPIError(createAPIError(ErrorCodes.InvalidRequest, `Unknown method: ${method}.`)),
        };
      }
      const approval = this.#approved.get(origin);
      if (!approval) {
        return {
          ok: false,
          error: serializeAPIError(
            createAPIError(ErrorCodes.Disconnected, "The DApp is not connected to Shade Wallet."),
          ),
        };
      }
      if (!this.#provingGrants.has(origin)) {
        return {
          ok: false,
          error: serializeAPIError(
            createAPIError(
              ErrorCodes.InvalidRequest,
              "This site must be approved as a proving provider before Shade will prove a circuit.",
            ),
          ),
        };
      }
      if (!this.#prover) {
        return {
          ok: false,
          error: serializeAPIError(
            createAPIError(
              ErrorCodes.InternalError,
              "No proving provider is configured. Unit tests inject a labelled simulated prover; live proving uses the local proof server at :6301.",
            ),
          ),
        };
      }
      const preimageHex = typeof args[0] === "string" ? args[0] : "";
      const keyLocation = typeof args[1] === "string" ? args[1] : "";
      if (method === "checkCircuit") {
        return { ok: true, result: await this.#prover.check(preimageHex, keyLocation) };
      }
      const overwrite = typeof args[2] === "string" ? args[2] : undefined;
      return { ok: true, result: await this.#prover.prove(preimageHex, keyLocation, overwrite) };
    } catch (err) {
      return { ok: false, error: serializeAPIError(connectorTxErrorFromUnknown(err)) };
    }
  }

  #dispatchRpc(origin: string, method: string, args: unknown[] = []): RpcResult {
    if (isUnsupportedConnectorSignMethod(method)) {
      return { ok: false, error: serializeAPIError(unsupportedConnectorSignRefusal(method)) };
    }
    if (isConnectorTxMethod(method) || isConnectorProveMethod(method)) {
      return {
        ok: false,
        error: serializeAPIError(
          createAPIError(
            ErrorCodes.InvalidRequest,
            `${method} requires a per-origin approval screen.`,
          ),
        ),
      };
    }
    if (!READ_METHODS.has(method)) {
      return {
        ok: false,
        error: serializeAPIError(createAPIError(ErrorCodes.InvalidRequest, `Unknown method: ${method}.`)),
      };
    }
    const approval = this.#approved.get(origin);
    if (method === "getConnectionStatus") {
      return {
        ok: true,
        result: approval
          ? { status: "connected", networkId: approval.networkId }
          : { status: "disconnected" },
      };
    }
    if (!approval) {
      return {
        ok: false,
        error: serializeAPIError(
          createAPIError(ErrorCodes.Disconnected, "The DApp is not connected to Shade Wallet."),
        ),
      };
    }
    return { ok: true, result: this.#read(approval, method, args) };
  }

  #read(approval: ApprovedConnection, method: string, args: unknown[]): unknown {
    const balances = this.#balances();
    switch (method) {
      case "getUnshieldedAddress":
        return { unshieldedAddress: approval.addresses.unshielded };
      case "getShieldedAddresses":
        return {
          shieldedAddress: approval.addresses.shielded,
          shieldedCoinPublicKey: approval.addresses.shieldedCoinPublicKey,
          shieldedEncryptionPublicKey: approval.addresses.shieldedEncryptionPublicKey,
        };
      case "getDustAddress":
        return { dustAddress: approval.addresses.dust };
      case "getUnshieldedBalances":
        return tokenRecord(balances?.unshielded.tokens ?? []);
      case "getShieldedBalances":
        return tokenRecord(balances?.shielded.tokens ?? []);
      case "getDustBalance":
        return {
          balance: BigInt(balances?.dust.amount ?? "0"),
          cap: 0n,
        };
      case "getTxHistory": {
        const pageNumber = Number(args[0] ?? 0);
        const pageSize = Number(args[1] ?? 0);
        if (!Number.isInteger(pageNumber) || pageNumber < 0 || !Number.isInteger(pageSize) || pageSize < 0) {
          throw new Error("History paging is invalid.");
        }
        return [];
      }
      case "getConfiguration":
        return previewConnectorConfiguration();
      case "hintUsage":
        return undefined;
      default:
        return undefined;
    }
  }

  #settleConnect(requestId: string, decision: ConnectDecision): void {
    const pending = this.#pendingConnect.get(requestId);
    if (!pending) return;
    this.#pendingConnect.delete(requestId);
    if (pending.timer) clearTimeout(pending.timer);
    pending.resolve(decision);
  }
}

function tokenRecord(tokens: readonly { tokenType: string; amount: string }[]): Record<string, bigint> {
  const record: Record<string, bigint> = {};
  for (const token of tokens) record[token.tokenType] = BigInt(token.amount);
  return record;
}
