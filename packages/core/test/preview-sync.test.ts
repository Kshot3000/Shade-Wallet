import { describe, expect, it } from "vitest";
import { MainnetGatedError, NetworkError } from "../src/errors.js";
import {
  formatSubunits,
  isNightTokenType,
  nightAmount,
  summarizeBalances,
} from "../src/balances.js";
import {
  DEFAULT_PREVIEW_SKIP_LEDGER_V8_DUST_HISTORY,
  PREVIEW_HOST_PERMISSIONS,
  buildPreviewSyncConfig,
  previewFacadeConfiguration,
  readPreviewChainHead,
} from "../src/preview-config.js";
import { SHADE_LOCAL_PROOF_SERVER_URL } from "../src/proof-server.js";
import { assertActionAllowed, prepareEndpoints } from "../src/networks.js";

const NIGHT_HEX = "0000000000000000000000000000000000000000000000000000000000000000";

describe("Preview (testnet) sync config", () => {
  it("builds a Preview facade config with public endpoints, no token, and proof server :6301", () => {
    const config = buildPreviewSyncConfig();
    expect(config.networkId).toBe("preview");
    expect(config.kind).toBe("testnet");
    expect(config.label).toBe("Preview (testnet)");
    expect(config.indexerClientConnection.indexerHttpUrl).toBe(
      "https://indexer.preview.midnight.network/api/v4/graphql",
    );
    expect(config.indexerClientConnection.indexerWsUrl).toBe(
      "wss://indexer.preview.midnight.network/api/v4/graphql/ws",
    );
    expect(config.relayURL.toString()).toContain("wss://rpc.preview.midnight.network");
    expect(config.provingServerUrl.toString()).toBe(`${SHADE_LOCAL_PROOF_SERVER_URL}/`);
    expect(config.provingServerUrl.port).toBe("6301");
    expect(config.indexerClientConnection.indexerHttpUrl.includes("project_id")).toBe(false);
    expect(JSON.stringify(config).includes("project_id")).toBe(false);
    expect(PREVIEW_HOST_PERMISSIONS.some((h) => h.includes("indexer.preview.midnight.network"))).toBe(
      true,
    );
  });


  it("keeps skipLedgerV8DustHistory off by default, allows opt-in, and does not set a cursor probe", () => {
    expect(DEFAULT_PREVIEW_SKIP_LEDGER_V8_DUST_HISTORY).toBe(false);
    const off = buildPreviewSyncConfig();
    expect(off.skipLedgerV8DustHistory).toBe(false);
    const on = buildPreviewSyncConfig({ skipLedgerV8DustHistory: true });
    expect(on.skipLedgerV8DustHistory).toBe(true);
    const facade = previewFacadeConfiguration(on, { kind: "test-storage" });
    expect(facade.skipLedgerV8DustHistory).toBe(true);
    expect(facade.txHistoryStorage).toEqual({ kind: "test-storage" });
    expect("dustTimelineStartProbe" in facade).toBe(false);
    const offFacade = previewFacadeConfiguration(off, { kind: "test-storage" });
    expect(offFacade.skipLedgerV8DustHistory).toBe(false);
  });

  it("refuses a proof server on port 6300", () => {
    expect(() => buildPreviewSyncConfig({ proofServerUrl: "http://127.0.0.1:6300" })).toThrow(
      /6300/,
    );
  });

  it("still refuses mainnet and Simulated sync through the existing gates", () => {
    expect(() => assertActionAllowed("mainnet", "sync")).toThrow(MainnetGatedError);
    expect(() => prepareEndpoints("mainnet")).toThrow(MainnetGatedError);
    expect(() => prepareEndpoints("simulated")).toThrow(NetworkError);
  });
});

describe("balance snapshot summarizer", () => {
  it("labels Preview (testnet) and isolates native tNIGHT from other token colours", () => {
    const snapshot = summarizeBalances(
      {
        isSynced: true,
        unshielded: {
          balances: {
            [NIGHT_HEX]: 1_000n,
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa": 7n,
          },
          progress: {
            appliedIndex: 10n,
            highestIndex: 12n,
            highestRelevantIndex: 11n,
            highestRelevantWalletIndex: 10n,
            isConnected: true,
          },
        },
        shielded: { balances: { "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb": 3n } },
        dust: {
          balance: () => 42n,
          totalCoins: [{}, {}],
        },
      },
      { now: new Date("2026-11-30T10:22:00.000Z") },
    );

    expect(snapshot.networkId).toBe("preview");
    expect(snapshot.networkLabel).toBe("Preview (testnet)");
    expect(snapshot.kind).toBe("testnet");
    expect(snapshot.source).toBe("preview-indexer");
    expect(snapshot.synced).toBe(true);
    expect(snapshot.asOf).toBe("2026-11-30T10:22:00.000Z");
    expect(nightAmount(snapshot.unshielded.tokens)).toBe("1000");
    expect(snapshot.unshielded.tokens[0]?.isNight).toBe(true);
    expect(snapshot.unshielded.tokens).toHaveLength(2);
    expect(snapshot.shielded.tokens[0]?.amount).toBe("3");
    expect(snapshot.dust.amount).toBe("42");
    expect(snapshot.dust.coinCount).toBe(2);
    expect(snapshot.dust.registration).toBe("no-night");
    expect(snapshot.dust.generation).toBeNull();
    expect(snapshot.activity).toEqual([]);
    expect(snapshot.progress.unshielded?.appliedIndex).toBe("10");
    expect(isNightTokenType(NIGHT_HEX)).toBe(true);
    expect(isNightTokenType(`unshielded:${NIGHT_HEX}`)).toBe(true);
    expect(formatSubunits("1000")).toBe("1,000");
  });

  it("records unsynced snapshots when the facade has not finished", () => {
    const snapshot = summarizeBalances({ isSynced: false, unshielded: { balances: {} } });
    expect(snapshot.synced).toBe(false);
    expect(snapshot.kind).toBe("testnet");
    expect(nightAmount(snapshot.unshielded.tokens)).toBe("0");
    expect(snapshot.dust.amount).toBe("0");
  });
});

describe("readPreviewChainHead", () => {
  it("parses indexer height and RPC chain name from a mocked Preview (testnet) response", async () => {
    const calls: string[] = [];
    const head = await readPreviewChainHead({
      fetch: async (url, init) => {
        calls.push(`${init?.method} ${url}`);
        if (String(url).includes("indexer.preview.midnight.network")) {
          return {
            ok: true,
            status: 200,
            text: async () =>
              JSON.stringify({ data: { block: { height: 335935, hash: "abc123" } } }),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ jsonrpc: "2.0", id: 1, result: "Midnight Preview" }),
        };
      },
    });
    expect(head.networkLabel).toBe("Preview (testnet)");
    expect(head.kind).toBe("testnet");
    expect(head.height).toBe(335935);
    expect(head.hash).toBe("abc123");
    expect(head.chain).toBe("Midnight Preview");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("indexer.preview.midnight.network");
    expect(calls[1]).toContain("rpc.preview.midnight.network");
  });
});

describe("local Preview node transport", () => {
  it("routes sync, submission, and proving to loopback without changing the chain", () => {
    const config = buildPreviewSyncConfig({ connection: "local-node" });
    expect(config.networkId).toBe("preview");
    expect(config.kind).toBe("testnet");
    expect(config.indexerClientConnection).toEqual({
      indexerHttpUrl: "http://127.0.0.1:8088/api/v4/graphql",
      indexerWsUrl: "ws://127.0.0.1:8088/api/v4/graphql/ws",
    });
    expect(config.relayURL.hostname).toBe("127.0.0.1");
    expect(config.nodeClientConnection.nodeURL).toBe("ws://127.0.0.1:9944");
    expect(config.provingServerUrl.hostname).toBe("127.0.0.1");
  });

  it("refuses a proof-server override in local-node mode", () => {
    expect(() => buildPreviewSyncConfig({
      connection: "local-node", proofServerUrl: "https://prover.example:6301",
    })).toThrow(/loopback proof server/);
  });

  it("does not fall back to a public indexer when the local indexer fails", async () => {
    const requested: string[] = [];
    await expect(readPreviewChainHead({
      connection: "local-node",
      fetch: async url => {
        requested.push(url);
        return { ok: false, status: 503, text: async () => "" };
      },
    })).rejects.toThrow(/503/);
    expect(requested).toEqual(["http://127.0.0.1:8088/api/v4/graphql"]);
  });
});
