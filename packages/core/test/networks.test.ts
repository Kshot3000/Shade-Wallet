import { describe, expect, it } from "vitest";
import { MainnetGatedError, NetworkError } from "../src/errors.js";
import {
  DEFAULT_NETWORK_ID,
  NETWORKS,
  assertActionAllowed,
  formatNetworkLabel,
  isMainnet,
  prepareEndpoints,
} from "../src/networks.js";

describe("networks", () => {
  it("labels Preview and Preprod as testnet, undeployed as local, simulated as simulated", () => {
    expect(formatNetworkLabel("preview")).toBe("Preview (testnet)");
    expect(formatNetworkLabel("preprod")).toBe("Preprod (testnet)");
    expect(formatNetworkLabel("undeployed")).toBe("Undeployed (local)");
    expect(formatNetworkLabel("simulated")).toBe("Simulated (simulated)");
    expect(formatNetworkLabel("mainnet")).toBe("Mainnet (gated)");
    expect(NETWORKS.preview.kind).toBe("testnet");
    expect(NETWORKS.preprod.kind).toBe("testnet");
    expect(DEFAULT_NETWORK_ID).toBe("preview");
  });

  it("allows catalog views of mainnet but gates sync, sign, and broadcast", () => {
    expect(isMainnet("mainnet")).toBe(true);
    expect(() => assertActionAllowed("mainnet", "view-catalog")).not.toThrow();
    expect(() => assertActionAllowed("mainnet", "sync")).toThrow(MainnetGatedError);
    expect(() => assertActionAllowed("mainnet", "sign")).toThrow(MainnetGatedError);
    expect(() => assertActionAllowed("mainnet", "broadcast")).toThrow(MainnetGatedError);
    expect(() => prepareEndpoints("mainnet", { blockfrostProjectId: "nightmainnet-test" })).toThrow(
      MainnetGatedError,
    );
  });

  it("prepares Preview endpoints without a token", () => {
    const prepared = prepareEndpoints("preview");
    expect(prepared.kind).toBe("testnet");
    expect(prepared.label).toBe("Preview (testnet)");
    expect(prepared.indexerHttp).toBe(
      "https://indexer.preview.midnight.network/api/v4/graphql",
    );
    expect(prepared.nodeRpc).toContain("rpc.preview.midnight.network");
    expect(prepared.indexerHttp.includes("project_id")).toBe(false);
  });

  it("requires a Preprod Blockfrost token at runtime and refuses a Mainnet-looking one", () => {
    expect(() => prepareEndpoints("preprod")).toThrow(NetworkError);
    const prepared = prepareEndpoints("preprod", {
      blockfrostProjectId: "nightpreprod-test-token",
    });
    expect(prepared.kind).toBe("testnet");
    expect(prepared.indexerHttp).toContain("project_id=nightpreprod-test-token");
    expect(prepared.nodeWs).toContain("project_id=nightpreprod-test-token");
    expect(() =>
      prepareEndpoints("preprod", { blockfrostProjectId: "nightmainnet-wrong" }),
    ).toThrow(/expected prefix/);
  });

  it("refuses sync on Simulated (simulated) because it is not a chain", () => {
    expect(() => prepareEndpoints("simulated")).toThrow(/offline/i);
    expect(() => assertActionAllowed("simulated", "sign")).toThrow(/not a Midnight network/i);
  });
});
