import {
  type ConnectorAddresses,
  type SerializedAPIError,
  ErrorCodes,
  assertConnectorNetwork,
  connectorErrorFromUnknown,
  createAPIError,
  formatNetworkLabel,
  previewConnectorConfiguration,
  serializeAPIError,
} from "@shade-wallet/core";
import type { WalletBalances } from "@shade-wallet/core";

export type ConnectRequest = {
  requestId: string;
  origin: string;
  networkId: "preview";
  networkLabel: string;
  createdAt: number;
};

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

const SIGN_METHODS = new Set([
  "balanceUnsealedTransaction",
  "balanceSealedTransaction",
  "makeTransfer",
  "makeIntent",
  "signData",
  "submitTransaction",
  "getProvingProvider",
]);

const SEND_REFUSAL =
  "Shade Wallet does not sign or send in this build. Preview (testnet) connect is read-only.";

export class ConnectorHost {
  #pending = new Map<
    string,
    { request: ConnectRequest; resolve: (decision: ConnectDecision) => void; timer?: ReturnType<typeof setTimeout> }
  >();
  #approved = new Map<string, ApprovedConnection>();
  #now: () => number;
  #id: () => string;
  #timeoutMs: number;
  #balances: () => WalletBalances | null;

  constructor(
    options: {
      now?: () => number;
      id?: () => string;
      timeoutMs?: number;
      balances?: () => WalletBalances | null;
      approvals?: readonly ApprovedConnection[];
    } = {},
  ) {
    this.#now = options.now ?? Date.now;
    this.#id = options.id ?? (() => crypto.randomUUID());
    this.#timeoutMs = options.timeoutMs ?? 5 * 60 * 1000;
    this.#balances = options.balances ?? (() => null);
    for (const approval of options.approvals ?? []) {
      this.#approved.set(approval.origin, approval);
    }
  }

  listApprovals(): ApprovedConnection[] {
    return [...this.#approved.values()];
  }

  approvalFor(origin: string): ApprovedConnection | null {
    return this.#approved.get(origin) ?? null;
  }

  loadApprovals(approvals: readonly ApprovedConnection[]): void {
    this.#approved.clear();
    for (const approval of approvals) this.#approved.set(approval.origin, approval);
  }

  setBalances(balances: () => WalletBalances | null): void {
    this.#balances = balances;
  }

  pendingRequest(requestId: string): ConnectRequest | null {
    return this.#pending.get(requestId)?.request ?? null;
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
      requestId: this.#id(),
      origin,
      networkId: "preview",
      networkLabel: formatNetworkLabel("preview"),
      createdAt: this.#now(),
    };
    const decision = new Promise<ConnectDecision>((resolve) => {
      const timer = setTimeout(() => {
        this.#settle(
          request.requestId,
          {
            ok: false,
            error: serializeAPIError(
              createAPIError(ErrorCodes.Rejected, "The connection request timed out."),
            ),
          },
        );
      }, this.#timeoutMs);
      this.#pending.set(request.requestId, { request, resolve, timer });
    });
    return { request, decision };
  }

  approve(requestId: string, addresses: ConnectorAddresses): ApprovedConnection {
    const pending = this.#pending.get(requestId);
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
    this.#settle(requestId, { ok: true, connection });
    return connection;
  }

  reject(requestId: string, reason = "The user rejected the connection."): void {
    this.#settle(requestId, {
      ok: false,
      error: serializeAPIError(createAPIError(ErrorCodes.Rejected, reason)),
    });
  }

  cancel(requestId: string): void {
    if (!this.#pending.has(requestId)) return;
    this.reject(requestId, "The connection request was closed.");
  }

  revoke(origin: string): boolean {
    return this.#approved.delete(origin);
  }

  dispatchRpc(origin: string, method: string, args: unknown[] = []): RpcResult {
    try {
      return this.#dispatchRpc(origin, method, args);
    } catch (err) {
      return { ok: false, error: serializeAPIError(connectorErrorFromUnknown(err)) };
    }
  }

  #dispatchRpc(origin: string, method: string, args: unknown[] = []): RpcResult {
    if (SIGN_METHODS.has(method)) {
      return {
        ok: false,
        error: serializeAPIError(createAPIError(ErrorCodes.InvalidRequest, SEND_REFUSAL)),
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

  #settle(requestId: string, decision: ConnectDecision): void {
    const pending = this.#pending.get(requestId);
    if (!pending) return;
    this.#pending.delete(requestId);
    if (pending.timer) clearTimeout(pending.timer);
    pending.resolve(decision);
  }
}

function tokenRecord(tokens: readonly { tokenType: string; amount: string }[]): Record<string, bigint> {
  const record: Record<string, bigint> = {};
  for (const token of tokens) record[token.tokenType] = BigInt(token.amount);
  return record;
}

