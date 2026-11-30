import { describe, expect, it } from "vitest";
import { MainnetGatedError, SendError } from "../src/errors.js";
import { resolveProofServerUrl } from "../src/proof-server.js";
import { assertPreviewSendAllowed, assertPreviewUnshieldedAddress, previewUnshieldedReceiver, sendUnshieldedPreviewSimulated, estimateUnshieldedPreviewFeeSimulated } from "../src/preview-send.js";

const PREVIEW = "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2";
const MAINNET = "mn_addr19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpqunjqeq";
const SHIELDED = "mn_shield-addr_preview1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2cy9mucu";

describe("Preview (testnet) send policy", () => {
  it("allows Preview send checks and refuses a proof server on port 6300", () => {
    expect(() => assertPreviewSendAllowed()).not.toThrow();
    expect(() => resolveProofServerUrl("http://127.0.0.1:6300")).toThrow(/6301/);
    expect(resolveProofServerUrl("http://127.0.0.1:6301").url.href).toBe("http://127.0.0.1:6301/");
  });

  it("accepts a Preview unshielded address and refuses mainnet or shielded destinations", () => {
    expect(assertPreviewUnshieldedAddress(PREVIEW)).toBe(PREVIEW);
    expect(previewUnshieldedReceiver(PREVIEW).data.length).toBe(32);
    expect(() => assertPreviewUnshieldedAddress(MAINNET)).toThrow(MainnetGatedError);
    expect(() => assertPreviewUnshieldedAddress(SHIELDED)).toThrow(SendError);
  });
});

describe("Preview (testnet) send with a simulated prover", () => {
  it("submits through a clearly labelled simulated prover and does not contact a proof server", async () => {
    const calls: { to: string; amount: bigint }[] = [];
    const result = await sendUnshieldedPreviewSimulated(PREVIEW, 1_000_000n, {
      kind: "simulated",
      proveAndSubmit: async (recipe) => {
        calls.push(recipe);
        return "simulated-txid-001";
      },
    });
    expect(result.kind).toBe("simulated");
    expect(result.networkLabel).toBe("Preview (testnet)");
    expect(result.txId).toBe("simulated-txid-001");
    expect(result.to).toBe(PREVIEW);
    expect(result.amount).toBe("1000000");
    expect(calls).toEqual([{ to: PREVIEW, amount: 1_000_000n }]);
  });

  it("refuses a mainnet destination even when the prover is simulated", async () => {
    await expect(
      sendUnshieldedPreviewSimulated(MAINNET, 1_000_000n, {
        kind: "simulated",
        proveAndSubmit: async () => "should-not-run",
      }),
    ).rejects.toThrow(MainnetGatedError);
  });
});

describe("Preview (testnet) DUST fee estimate with a simulated estimator", () => {
  it("returns a labelled simulated fee and does not contact a proof server", async () => {
    const result = await estimateUnshieldedPreviewFeeSimulated(PREVIEW, 1_000_000n, {
      kind: "simulated",
      estimateFee: async ({ to, amount }) => {
        expect(to).toBe(PREVIEW);
        expect(amount).toBe(1_000_000n);
        return 42_000_000_000_000n;
      },
    });
    expect(result.kind).toBe("simulated");
    expect(result.source).toBe("simulated");
    expect(result.networkLabel).toBe("Preview (testnet)");
    expect(result.fee).toBe("42000000000000");
  });

  it("refuses a mainnet destination even when the estimator is simulated", async () => {
    await expect(
      estimateUnshieldedPreviewFeeSimulated(MAINNET, 1_000_000n, {
        kind: "simulated",
        estimateFee: async () => 1n,
      }),
    ).rejects.toThrow(MainnetGatedError);
  });
});
