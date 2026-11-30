export const SHADE_PAGE_CHANNEL = "shade-wallet/dapp-connector";
export const SHADE_EXT_PREFIX = "shade.connector";

export type PageToContent =
  | { channel: typeof SHADE_PAGE_CHANNEL; source: "page"; id: string; kind: "connect"; networkId: string }
  | { channel: typeof SHADE_PAGE_CHANNEL; source: "page"; id: string; kind: "rpc"; method: string; args: unknown[] };

export type ContentToPage =
  | { channel: typeof SHADE_PAGE_CHANNEL; source: "wallet"; id: string; ok: true; result: unknown }
  | { channel: typeof SHADE_PAGE_CHANNEL; source: "wallet"; id: string; ok: false; error: unknown };

export function isPageToContent(value: unknown): value is PageToContent {
  if (typeof value !== "object" || value === null) return false;
  const msg = value as { channel?: unknown; source?: unknown; id?: unknown; kind?: unknown };
  return msg.channel === SHADE_PAGE_CHANNEL && msg.source === "page" && typeof msg.id === "string";
}
