/**
 * Isolated-world content script. Injects the page-world connector and
 * relays messages. The DApp origin is taken from this frame, not from
 * payload fields the page can spoof.
 */
import { SHADE_PAGE_CHANNEL, isPageToContent, type ContentToPage } from "./messages.js";

const script = document.createElement("script");
script.src = chrome.runtime.getURL("inject.js");
script.setAttribute("data-icon", chrome.runtime.getURL("icons/icon128.png"));
script.addEventListener("load", () => script.remove());
(document.documentElement ?? document.head).prepend(script);

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window) return;
  if (!isPageToContent(event.data)) return;
  const origin = window.location.origin;
  const id = event.data.id;
  void chrome.runtime
    .sendMessage({
      type: event.data.kind === "connect" ? "shade.connector.connect" : "shade.connector.rpc",
      origin,
      networkId: event.data.kind === "connect" ? event.data.networkId : undefined,
      method: event.data.kind === "rpc" ? event.data.method : undefined,
      args: event.data.kind === "rpc" ? event.data.args : undefined,
    })
    .then((response: unknown) => {
      const payload = response as { ok?: boolean; result?: unknown; error?: unknown; channel?: unknown };
      const reply: ContentToPage =
        payload && payload.channel === SHADE_PAGE_CHANNEL
          ? (payload as ContentToPage)
          : payload?.ok
            ? { channel: SHADE_PAGE_CHANNEL, source: "wallet", id, ok: true, result: payload.result }
            : { channel: SHADE_PAGE_CHANNEL, source: "wallet", id, ok: false, error: payload?.error };
      window.postMessage(reply, origin);
    })
    .catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : "The wallet could not be reached.";
      window.postMessage(
        {
          channel: SHADE_PAGE_CHANNEL,
          source: "wallet",
          id,
          ok: false,
          error: { type: "DAppConnectorAPIError", code: "InternalError", reason, message: reason },
        } satisfies ContentToPage,
        origin,
      );
    });
});
