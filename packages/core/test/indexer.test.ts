import { describe, expect, it } from "vitest";
import { IndexerError, MainnetGatedError, NetworkError } from "../src/errors.js";
import {
  createIndexerClient,
  type IndexerFetch,
} from "../src/indexer.js";

const PREVIEW_INDEXER = "https://indexer.preview.midnight.network/api/v4/graphql";

const BLOCK = {
  hash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  height: 424242,
  timestamp: 1796000000000,
  protocolVersion: 2001100,
};

function fakeFetch(payload: unknown, status = 200): IndexerFetch {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  });
}

describe("indexer client (Phase 2 slice 1)", () => {
  it("defaults to Preview (testnet) and reads the latest block", async () => {
    let seenUrl = "";
    let seenBody = "";
    const fetchFn: IndexerFetch = async (input, init) => {
      seenUrl = input;
      seenBody = init.body;
      return { ok: true, status: 200, json: async () => ({ data: { block: BLOCK } }) };
    };
    const client = createIndexerClient("preview", { fetchFn });
    expect(client.label).toBe("Preview (testnet)");
    expect(client.indexerHttp).toBe(PREVIEW_INDEXER);

    const block = await client.getLatestBlock();
    expect(block).toEqual(BLOCK);
    expect(seenUrl).toBe(PREVIEW_INDEXER);
    const sent = JSON.parse(seenBody) as { query: string };
    expect(sent.query).toContain("block");
    expect(sent.query).not.toContain("offset");
  });

  it("reads a block by height and returns null when there is none", async () => {
    const client = createIndexerClient("preview", {
      fetchFn: fakeFetch({ data: { block: BLOCK } }),
    });
    await expect(client.getBlockByHeight(424242)).resolves.toEqual(BLOCK);

    const empty = createIndexerClient("preview", {
      fetchFn: fakeFetch({ data: { block: null } }),
    });
    await expect(empty.getBlockByHeight(999999999)).resolves.toBeNull();
  });

  it("rejects a bad height before any network call", async () => {
    const client = createIndexerClient("preview", {
      fetchFn: fakeFetch({ data: { block: BLOCK } }),
    });
    await expect(client.getBlockByHeight(-1)).rejects.toThrow(IndexerError);
    await expect(client.getBlockByHeight(1.5)).rejects.toThrow(IndexerError);
  });

  it("surfaces GraphQL errors, HTTP errors, and malformed blocks", async () => {
    const gql = createIndexerClient("preview", {
      fetchFn: fakeFetch({ errors: [{ message: "boom" }] }),
    });
    await expect(gql.getLatestBlock()).rejects.toThrow(/boom/);

    const http = createIndexerClient("preview", {
      fetchFn: fakeFetch({}, 503),
    });
    await expect(http.getLatestBlock()).rejects.toThrow(/503/);

    const malformed = createIndexerClient("preview", {
      fetchFn: fakeFetch({ data: { block: { hash: "x" } } }),
    });
    await expect(malformed.getLatestBlock()).rejects.toThrow(IndexerError);
  });

  it("keeps mainnet gated and simulated offline", () => {
    expect(() => createIndexerClient("mainnet", { fetchFn: fakeFetch({}) })).toThrow(
      MainnetGatedError,
    );
    expect(() => createIndexerClient("simulated", { fetchFn: fakeFetch({}) })).toThrow(
      NetworkError,
    );
  });

  it("requires a runtime token for Preprod (testnet)", () => {
    expect(() => createIndexerClient("preprod", { fetchFn: fakeFetch({}) })).toThrow(
      /Blockfrost/,
    );
  });
});
