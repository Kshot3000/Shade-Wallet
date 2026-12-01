import { describe, expect, it } from "vitest";
import {
  SHADE_DEV_FEE_ADDRESS,
  SHADE_DEV_FEE_SUBUNITS,
  devFeeDisclosureLine,
  devFeeForNetwork,
} from "../src/dev-fee.js";

// Kyle's dev-fee decision (2026-12-01) is pinned character-for-character:
// 0.01 NIGHT per transaction to his designated mainnet shielded address.
// Any change to either value must come from Kyle, not from a refactor.
describe("Shade dev fee (Kyle, 2026-12-01)", () => {
  it("pins the fee address exactly as Kyle supplied it", () => {
    expect(SHADE_DEV_FEE_ADDRESS).toBe(
      "mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q",
    );
  });

  it("is a mainnet shielded address, not a testnet one", () => {
    expect(SHADE_DEV_FEE_ADDRESS.startsWith("mn_shield-addr1")).toBe(true);
    expect(SHADE_DEV_FEE_ADDRESS).not.toContain("_preview");
    expect(SHADE_DEV_FEE_ADDRESS).not.toContain("_testnet");
  });

  it("pins the amount at 0.01 NIGHT in subunits", () => {
    expect(SHADE_DEV_FEE_SUBUNITS).toBe(10_000n);
  });

  it("collects only on mainnet", () => {
    expect(devFeeForNetwork("mainnet")).toEqual({
      amountSubunits: 10_000n,
      address: SHADE_DEV_FEE_ADDRESS,
      networkId: "mainnet",
    });
    expect(devFeeForNetwork("preview")).toBeUndefined();
  });

  it("discloses before signing only where collected", () => {
    expect(devFeeDisclosureLine("mainnet")).toContain("0.01 NIGHT");
    expect(devFeeDisclosureLine("preview")).toBeUndefined();
  });
});
