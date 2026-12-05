/**
 * MV3 service worker. The unlocked session lives in the popup or the
 * approval window, never here. This worker brokers DApp Connector
 * connect / RPC messages and stores approved origins + public addresses.
 */
import {
  isConnectorProveMethod,
  isConnectorTxMethod,
  isUnsupportedConnectorSignMethod,
} from "@shade-wallet/core/connector-tx";
import { ConnectorHost } from "./connector/host.js";
import { ChromeWalletStore } from "./storage.js";

const store = new ChromeWalletStore();
const requestWindows = new Map<number, string>();
const host = new ConnectorHost();
let hydrated = false;

async function hydrate(): Promise<void> {
  const approvals = await store.readApprovals();
  const balances = await store.readBalances();
  host.loadApprovals(approvals);
  host.setBalances(() => balances);
  hydrated = true;
}

async function ensureReady(): Promise<void> {
  if (!hydrated) await hydrate();
  const balances = await store.readBalances();
  host.setBalances(() => balances);
}

void hydrate();
chrome.runtime.onInstalled.addListener(() => {
  void hydrate();
});
chrome.runtime.onStartup?.addListener(() => {
  void hydrate();
});

chrome.windows.onRemoved.addListener((windowId) => {
  const requestId = requestWindows.get(windowId);
  if (!requestId) return;
  requestWindows.delete(windowId);
  host.cancel(requestId);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  void handle(message)
    .then(sendResponse)
    .catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : "InternalError";
      sendResponse({
        ok: false,
        error: { type: "DAppConnectorAPIError", code: "InternalError", reason, message: reason },
      });
    });
  return true;
});

type ConnectorMessage = {
  type?: string;
  origin?: string;
  networkId?: string;
  method?: string;
  args?: unknown[];
  requestId?: string;
  addresses?: import("./connector/host.js").ApprovedConnection["addresses"];
  ok?: boolean;
  result?: unknown;
  error?: unknown;
};

async function handle(message: unknown): Promise<unknown> {
  await ensureReady();
  const msg = message as ConnectorMessage;
  if (msg.type === "shade.connector.connect") {
    const { request, decision } = host.requestConnect(msg.origin ?? "", msg.networkId ?? "");
    if (!request) return decision;
    const window = await chrome.windows.create({
      url: chrome.runtime.getURL(`approve.html?requestId=${encodeURIComponent(request.requestId)}`),
      type: "popup",
      width: 380,
      height: 640,
      focused: true,
    });
    if (window.id != null) requestWindows.set(window.id, request.requestId);
    const result = await decision;
    for (const [id, pending] of requestWindows) {
      if (pending === request.requestId) requestWindows.delete(id);
    }
    return result;
  }
  if (msg.type === "shade.connector.rpc") {
    const method = msg.method ?? "";
    const origin = msg.origin ?? "";
    const args = msg.args ?? [];
    if (isConnectorProveMethod(method)) {
      return host.dispatchProve(origin, method, args);
    }
    if (isConnectorTxMethod(method) || isUnsupportedConnectorSignMethod(method)) {
      const { request, decision } = host.requestTransaction(origin, method, args);
      if (!request) return decision;
      const window = await chrome.windows.create({
        url: chrome.runtime.getURL(`approve.html?requestId=${encodeURIComponent(request.requestId)}`),
        type: "popup",
        width: 380,
        height: 720,
        focused: true,
      });
      if (window.id != null) requestWindows.set(window.id, request.requestId);
      const result = await decision;
      for (const [id, pending] of requestWindows) {
        if (pending === request.requestId) requestWindows.delete(id);
      }
      return result;
    }
    return host.dispatchRpc(origin, method, args);
  }
  if (msg.type === "shade.connector.pending") {
    return { ok: true, request: host.pendingRequest(msg.requestId ?? "") };
  }
  if (msg.type === "shade.connector.approve") {
    if (!msg.requestId || !msg.addresses) {
      throw new Error("An approval is missing addresses.");
    }
    const connection = host.approve(msg.requestId, msg.addresses);
    await store.writeApprovals(host.listApprovals());
    return { ok: true, connection };
  }
  if (msg.type === "shade.connector.completeTx") {
    if (!msg.requestId) throw new Error("A transaction completion is missing a request id.");
    const ok = msg.ok !== false;
    host.completeTransaction(
      msg.requestId,
      ok
        ? { ok: true, result: msg.result }
        : {
            ok: false,
            error: (msg.error as import("@shade-wallet/core").SerializedAPIError) ?? {
              type: "DAppConnectorAPIError",
              code: "InternalError",
              reason: "The transaction could not be completed.",
              message: "The transaction could not be completed.",
            },
          },
    );
    return { ok: true };
  }
  if (msg.type === "shade.connector.reject") {
    if (msg.requestId) host.reject(msg.requestId);
    return { ok: true };
  }
  if (msg.type === "shade.connector.list") {
    return { ok: true, approvals: host.listApprovals() };
  }
  if (msg.type === "shade.connector.revoke") {
    const changed = host.revoke(msg.origin ?? "");
    if (changed) await store.writeApprovals(host.listApprovals());
    return { ok: true, revoked: changed };
  }
  return {
    ok: false,
    error: {
      type: "DAppConnectorAPIError",
      code: "InvalidRequest",
      reason: "Unknown message.",
      message: "Unknown message.",
    },
  };
}

export {};
