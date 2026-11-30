import {
  type APIError,
  type Configuration,
  type ConnectedAPI,
  type ErrorCode,
  ErrorCodes,
  type InitialAPI,
  type WalletConnectedAPI,
} from "@midnightntwrk/dapp-connector-api";
import { ConnectorError, MainnetGatedError } from "./errors.js";
import {
  type PreparedEndpoints,
  type ShadeNetworkId,
  formatNetworkLabel,
  getNetwork,
  prepareEndpoints,
} from "./networks.js";
import { SHADE_LOCAL_PROOF_SERVER_URL } from "./proof-server.js";

/** Stable reverse-DNS id. The window.midnight key is a fresh UUIDv4, not this. */
export const SHADE_CONNECTOR_RDNS = "dev.kshot.shade";
export const SHADE_CONNECTOR_NAME = "Shade Wallet";
export const SHADE_CONNECTOR_API_VERSION = "4.1.0";

/** Networks this Shade build will connect a DApp to. */
export const SHADE_CONNECTOR_NETWORKS = ["preview"] as const;
export type ShadeConnectorNetworkId = (typeof SHADE_CONNECTOR_NETWORKS)[number];

export type ShadeInitialAPI = InitialAPI;
export type ShadeConnectedAPI = ConnectedAPI;

export type SerializedAPIError = {
  type: "DAppConnectorAPIError";
  code: ErrorCode;
  reason: string;
  message: string;
};

/**
 * Refuse a DApp connect request that Shade cannot serve.
 * Mainnet is gated. This build only connects to Preview (testnet).
 */
export function assertConnectorNetwork(networkId: string): asserts networkId is ShadeConnectorNetworkId {
  const trimmed = networkId.trim();
  if (trimmed === "mainnet") {
    throw new MainnetGatedError("connect");
  }
  if (trimmed !== "preview") {
    const label = isShadeNetworkId(trimmed) ? formatNetworkLabel(trimmed) : JSON.stringify(trimmed);
    throw new ConnectorError(
      `Shade cannot connect to ${label}. This build only connects to Preview (testnet).`,
    );
  }
  getNetwork("preview");
}

export function isShadeNetworkId(value: string): value is ShadeNetworkId {
  return value === "preview" || value === "preprod" || value === "undeployed" || value === "mainnet" || value === "simulated";
}

export function createAPIError(code: ErrorCode, reason: string): APIError {
  const error = new Error(reason) as APIError;
  error.name = "APIError";
  error.type = "DAppConnectorAPIError";
  error.code = code;
  error.reason = reason;
  return error;
}

export function isAPIError(value: unknown): value is APIError {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "DAppConnectorAPIError" &&
    typeof (value as { code?: unknown }).code === "string" &&
    typeof (value as { reason?: unknown }).reason === "string"
  );
}

export function serializeAPIError(error: APIError): SerializedAPIError {
  return {
    type: "DAppConnectorAPIError",
    code: error.code,
    reason: error.reason,
    message: error.message,
  };
}

export function restoreAPIError(value: SerializedAPIError): APIError {
  return createAPIError(value.code, value.reason);
}

/** Map a thrown connect failure to a DApp Connector APIError. */
export function connectorErrorFromUnknown(error: unknown): APIError {
  if (isAPIError(error)) return error;
  if (error instanceof MainnetGatedError) {
    return createAPIError(ErrorCodes.InvalidRequest, error.message);
  }
  if (error instanceof ConnectorError) {
    return createAPIError(ErrorCodes.InvalidRequest, error.message);
  }
  const message = error instanceof Error ? error.message : "The request could not be completed.";
  return createAPIError(ErrorCodes.InternalError, message);
}

export function previewConnectorConfiguration(
  endpoints: PreparedEndpoints = prepareEndpoints("preview"),
): Configuration {
  return {
    indexerUri: endpoints.indexerHttp,
    indexerWsUri: endpoints.indexerWs,
    substrateNodeUri: endpoints.nodeWs,
    networkId: "preview",
    // Loopback only; Shade still refuses port 6300. No token is included.
    proverServerUri: SHADE_LOCAL_PROOF_SERVER_URL,
  };
}

export type ShadeInitialAPIOptions = {
  icon: string;
  connect: (networkId: string) => Promise<ConnectedAPI>;
};

/**
 * Install Shade's frozen InitialAPI under a fresh UUIDv4 on `target`
 * (normally `window`). Creates a non-writable `midnight` object when
 * this is the first wallet on the page.
 */
export function installShadeInitialApi(
  target: object,
  options: ShadeInitialAPIOptions,
): { key: string; api: InitialAPI } {
  const holder = target as { midnight?: Record<string, InitialAPI> };
  if (!Object.prototype.hasOwnProperty.call(holder, "midnight")) {
    Object.defineProperty(holder, "midnight", {
      value: Object.create(null),
      writable: false,
      configurable: false,
      enumerable: true,
    });
  }
  const api: InitialAPI = Object.freeze({
    rdns: SHADE_CONNECTOR_RDNS,
    name: SHADE_CONNECTOR_NAME,
    icon: options.icon,
    apiVersion: SHADE_CONNECTOR_API_VERSION,
    connect: options.connect,
  });
  const key = crypto.randomUUID();
  Object.defineProperty(holder.midnight, key, {
    value: api,
    writable: false,
    configurable: false,
    enumerable: true,
  });
  return { key, api };
}

export { ErrorCodes };
export type { APIError, Configuration, ConnectedAPI, ErrorCode, InitialAPI, WalletConnectedAPI };
