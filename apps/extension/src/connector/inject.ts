/**
 * Page-world script. No chrome APIs. Installs window.midnight under a
 * fresh UUIDv4 and forwards connect / RPC through window.postMessage.
 */
import {
  type ConnectedAPI,
  installShadeInitialApi,
  restoreAPIError,
  type SerializedAPIError,
} from "@shade-wallet/core/connector";
import { SHADE_PAGE_CHANNEL, type ContentToPage } from "./messages.js";

const icon = document.currentScript?.getAttribute("data-icon") ?? "";

function rpc(kind: "connect" | "rpc", payload: { networkId?: string; method?: string; args?: unknown[] }): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as ContentToPage | undefined;
      if (!data || data.channel !== SHADE_PAGE_CHANNEL || data.source !== "wallet" || data.id !== id) return;
      window.removeEventListener("message", onMessage);
      if (data.ok) resolve(data.result);
      else reject(restoreAPIError(data.error as SerializedAPIError));
    };
    window.addEventListener("message", onMessage);
    window.postMessage(
      {
        channel: SHADE_PAGE_CHANNEL,
        source: "page",
        id,
        kind,
        ...payload,
      },
      window.location.origin,
    );
  });
}

function connectedApi(): ConnectedAPI {
  const call = (method: string, ...args: unknown[]): Promise<never> =>
    rpc("rpc", { method, args }) as Promise<never>;
  const api: ConnectedAPI = {
    getShieldedBalances: () => call("getShieldedBalances"),
    getUnshieldedBalances: () => call("getUnshieldedBalances"),
    getDustBalance: () => call("getDustBalance"),
    getShieldedAddresses: () => call("getShieldedAddresses"),
    getUnshieldedAddress: () => call("getUnshieldedAddress"),
    getDustAddress: () => call("getDustAddress"),
    getTxHistory: (pageNumber, pageSize) => call("getTxHistory", pageNumber, pageSize),
    balanceUnsealedTransaction: (tx, options) => call("balanceUnsealedTransaction", tx, options),
    balanceSealedTransaction: (tx, options) => call("balanceSealedTransaction", tx, options),
    makeTransfer: (outputs, options) => call("makeTransfer", outputs, options),
    makeIntent: (inputs, outputs, options) => call("makeIntent", inputs, outputs, options),
    signData: (data, options) => call("signData", data, options),
    submitTransaction: (tx) => call("submitTransaction", tx),
    getProvingProvider: (provider) => call("getProvingProvider", provider),
    getConfiguration: () => call("getConfiguration"),
    getConnectionStatus: () => call("getConnectionStatus"),
    hintUsage: (methods) => call("hintUsage", methods),
  };
  return Object.freeze(api);
}

installShadeInitialApi(window, {
  icon,
  connect: async (networkId: string) => {
    await rpc("connect", { networkId });
    return connectedApi();
  },
});
