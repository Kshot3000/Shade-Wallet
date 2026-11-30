import { describe, expect, it } from "vitest";
import { MainnetGatedError, SendError } from "../src/errors.js";
import {
  assertPreviewShieldedAddress,
  estimateShieldedPreviewFeeSimulated,
  previewShieldedReceiver,
  sendShieldedPreviewSimulated,
} from "../src/preview-shielded-send.js";

const SHIELDED = "mn_shield-addr_preview1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2cy9mucu";
const UNSHIELDED = "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2";
const MAINNET = "mn_shield-addr1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2ckxvxuk";

describe("Preview (testnet) shielded send policy", () => {
  it("accepts a Preview shielded address and refuses mainnet or unshielded destinations", () => {
    expect(assertPreviewShieldedAddress(SHIELDED)).toBe(SHIELDED);
    const receiver = previewShieldedReceiver(SHIELDED);
    expect(receiver).toBeTruthy();
    expect(() => assertPreviewShieldedAddress(MAINNET)).toThrow(MainnetGatedError);
    expect(() => assertPreviewShieldedAddress(UNSHIELDED)).toThrow(SendError);
  });
});

describe("Preview (testnet) shielded send with a simulated prover", () => {
  it("submits through a clearly labelled simulated prover and does not contact a proof server", async () => {
    const calls: { to: string; amount: bigint }[] = [];
    const result = await sendShieldedPreviewSimulated(SHIELDED, 1_000_000n, {
      kind: "simulated",
      proveAndSubmit: async (recipe) => {
        calls.push(recipe);
        return "simulated-shielded-txid-001";
      },
    });
    expect(result.kind).toBe("simulated");
    expect(result.channel).toBe("shielded");
    expect(result.networkLabel).toBe("Preview (testnet)");
    expect(result.txId).toBe("simulated-shielded-txid-001");
    expect(result.to).toBe(SHIELDED);
    expect(result.amount).toBe("1000000");
    expect(calls).toEqual([{ to: SHIELDED, amount: 1_000_000n }]);
  });

  it("refuses a mainnet destination even when the prover is simulated", async () => {
    await expect(
      sendShieldedPreviewSimulated(MAINNET, 1_000_000n, {
        kind: "simulated",
        proveAndSubmit: async () => "should-not-run",
      }),
    ).rejects.toThrow(MainnetGatedError);
  });
});

describe("Preview (testnet) shielded DUST fee estimate with a simulated estimator", () => {
  it("returns a labelled simulated fee and does not contact a proof server", async () => {
    const result = await estimateShieldedPreviewFeeSimulated(SHIELDED, 1_000_000n, {
      kind: "simulated",
      estimateFee: async ({ to, amount }) => {
        expect(to).toBe(SHIELDED);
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
      estimateShieldedPreviewFeeSimulated(MAINNET, 1_000_000n, {
        kind: "simulated",
        estimateFee: async () => 1n,
      }),
    ).rejects.toThrow(MainnetGatedError);
  });
});
