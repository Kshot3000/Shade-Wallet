import { describe, expect, it } from "vitest";
import { lookupPreviewTransaction } from "../src/preview-tx.js";

const FAUCET_IDENTIFIER = "00390dee935bf5cc7f698b44cd779d0e0dd2778901b3d276fc5650da177c0a7c58";
const ADDR = "mn_addr_preview1j0rcj9rw78c5xkx7xuncrespl3tzrz6hdvmk207sg4uu8p9n4kcs2elgqu";

describe("lookupPreviewTransaction", () => {
  it("refuses a non-hex id", async () => {
    await expect(lookupPreviewTransaction("not-a-hash")).rejects.toThrow(/hex/);
  });

  it("looks up a transaction by identifier through the indexer GraphQL", async () => {
    const calls: unknown[] = [];
    const fetchFn = async (_url: string, init?: { body?: string }) => {
      calls.push(JSON.parse(init?.body ?? "{}"));
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            data: {
              transactions: [
                {
                  hash: "a08205cb9d5a59a720d7ea7b8212da31ac178aa780b922ec803d627a3247551a",
                  id: 120290,
                  protocolVersion: 2001100,
                  block: {
                    height: 336285,
                    hash: "18ad35076654d0fb8d45f9796f8834aae4dac558559b1d2612b2bf637f1009f9",
                    timestamp: 1796036250000,
                  },
                  unshieldedCreatedOutputs: [
                    {
                      owner: ADDR,
                      tokenType: "0000000000000000000000000000000000000000000000000000000000000000",
                      value: "5000000000",
                      outputIndex: 0,
                      registeredForDustGeneration: false,
                      spentAtTransaction: null,
                    },
                  ],
                  unshieldedSpentOutputs: [],
                },
              ],
            },
          }),
      };
    };
    const tx = await lookupPreviewTransaction(FAUCET_IDENTIFIER, { fetch: fetchFn });
    expect(tx).not.toBeNull();
    expect(tx?.networkLabel).toBe("Preview (testnet)");
    expect(tx?.kind).toBe("testnet");
    expect(tx?.hash).toBe("a08205cb9d5a59a720d7ea7b8212da31ac178aa780b922ec803d627a3247551a");
    expect(tx?.blockHeight).toBe(336285);
    expect(tx?.createdOutputs[0]?.owner).toBe(ADDR);
    expect(tx?.createdOutputs[0]?.value).toBe("5000000000");
    expect(tx?.createdOutputs[0]?.spent).toBe(false);
    const body = calls[0] as { variables: { offset: { identifier?: string } } };
    expect(body.variables.offset.identifier).toBe(FAUCET_IDENTIFIER);
  });
});
