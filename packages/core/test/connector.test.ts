import { describe, expect, it } from "vitest";
import {
  ConnectorError,
  ErrorCodes,
  MainnetGatedError,
  SHADE_CONNECTOR_API_VERSION,
  SHADE_CONNECTOR_NAME,
  SHADE_CONNECTOR_RDNS,
  SHADE_LOCAL_PROOF_SERVER_URL,
  assertConnectorNetwork,
  connectorErrorFromUnknown,
  createAPIError,
  installShadeInitialApi,
  isAPIError,
  previewConnectorConfiguration,
  restoreAPIError,
  serializeAPIError,
} from "../src/index.js";

describe("DApp Connector API 4.1.0 policy", () => {
  it("identifies Shade with a stable rdns and API 4.1.0", () => {
    expect(SHADE_CONNECTOR_RDNS).toBe("dev.kshot.shade");
    expect(SHADE_CONNECTOR_NAME).toBe("Shade Wallet");
    expect(SHADE_CONNECTOR_API_VERSION).toBe("4.1.0");
  });

  it("allows Preview (testnet) and refuses mainnet, Simulated, and other networks", () => {
    expect(() => assertConnectorNetwork("preview")).not.toThrow();
    expect(() => assertConnectorNetwork("mainnet")).toThrow(MainnetGatedError);
    expect(() => assertConnectorNetwork("simulated")).toThrow(ConnectorError);
    expect(() => assertConnectorNetwork("preprod")).toThrow(/Preview \(testnet\)/);
    expect(() => assertConnectorNetwork("undeployed")).toThrow(/Preview \(testnet\)/);
    expect(() => assertConnectorNetwork("unknown")).toThrow(ConnectorError);
  });

  it("maps a mainnet connect failure to a DApp Connector APIError", () => {
    try {
      assertConnectorNetwork("mainnet");
      throw new Error("expected refusal");
    } catch (err) {
      const apiError = connectorErrorFromUnknown(err);
      expect(isAPIError(apiError)).toBe(true);
      expect(apiError.type).toBe("DAppConnectorAPIError");
      expect(apiError.code).toBe(ErrorCodes.InvalidRequest);
      expect(apiError.reason).toMatch(/mainnet/i);
      expect(apiError.reason).toMatch(/gated/i);
      const restored = restoreAPIError(serializeAPIError(apiError));
      expect(restored.code).toBe(apiError.code);
      expect(restored.reason).toBe(apiError.reason);
    }
  });

  it("reports Preview (testnet) endpoints in getConfiguration with no project token", () => {
    const config = previewConnectorConfiguration();
    expect(config.networkId).toBe("preview");
    expect(config.indexerUri).toBe("https://indexer.preview.midnight.network/api/v4/graphql");
    expect(config.indexerWsUri).toBe("wss://indexer.preview.midnight.network/api/v4/graphql/ws");
    expect(config.substrateNodeUri).toContain("wss://rpc.preview.midnight.network");
    expect(config.proverServerUri).toBe(SHADE_LOCAL_PROOF_SERVER_URL);
    expect(JSON.stringify(config).includes("project_id")).toBe(false);
  });

  it("installs a frozen InitialAPI under a fresh UUIDv4 and does not use a fixed key", () => {
    const target: { midnight?: Record<string, unknown> } = {};
    const first = installShadeInitialApi(target, {
      icon: "https://example.invalid/icon.png",
      connect: async () => {
        throw new Error("unused");
      },
    });
    expect(first.key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(target.midnight?.[first.key]).toBe(first.api);
    expect(first.api.rdns).toBe("dev.kshot.shade");
    expect(first.api.apiVersion).toBe("4.1.0");
    expect(first.api.name).toBe("Shade Wallet");
    expect(Object.isFrozen(first.api)).toBe(true);
    expect(() => {
      (first.api as { name: string }).name = "Other";
    }).toThrow();
    const midnightDesc = Object.getOwnPropertyDescriptor(target, "midnight");
    expect(midnightDesc?.writable).toBe(false);
    expect(midnightDesc?.configurable).toBe(false);
    const entryDesc = Object.getOwnPropertyDescriptor(target.midnight, first.key);
    expect(entryDesc?.writable).toBe(false);
    expect(entryDesc?.configurable).toBe(false);
    expect(entryDesc?.enumerable).toBe(true);

    const second = installShadeInitialApi(target, {
      icon: "https://example.invalid/icon.png",
      connect: async () => {
        throw new Error("unused");
      },
    });
    expect(second.key).not.toBe(first.key);
    expect(Object.keys(target.midnight ?? {})).toHaveLength(2);
    expect(target.midnight && "mnLace" in target.midnight).toBe(false);
    expect(target.midnight && "shade" in target.midnight).toBe(false);
  });

  it("builds a typed APIError for a user rejection", () => {
    const error = createAPIError(ErrorCodes.Rejected, "The user rejected the connection.");
    expect(error.type).toBe("DAppConnectorAPIError");
    expect(error.code).toBe("Rejected");
    expect(error).toBeInstanceOf(Error);
  });
});
