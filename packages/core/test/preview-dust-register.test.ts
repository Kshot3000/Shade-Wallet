import { describe, expect, it } from "vitest";
import { SendError } from "../src/errors.js";
import {
  countNightRegistration,
  noRegistrationOutcomeFor,
  registerPreviewDustSimulated,
  type NightCoinLike,
} from "../src/preview-dust-register.js";

const NIGHT_HEX = "0000000000000000000000000000000000000000000000000000000000000000";

function nightCoin(registered: boolean): NightCoinLike {
  return {
    utxo: { type: NIGHT_HEX, value: 5_000_000_000n },
    meta: { ctime: new Date("2026-11-30T00:00:00Z"), registeredForDustGeneration: registered },
  };
}

describe("Preview (testnet) DUST registration counts", () => {
  it("counts only NIGHT coins, split by their registration flag", () => {
    const counts = countNightRegistration([
      nightCoin(true),
      nightCoin(false),
      nightCoin(false),
      { utxo: { type: "some-other-token", value: 1n }, meta: { registeredForDustGeneration: false } },
    ]);
    expect(counts).toEqual({ registeredNightCount: 1, unregisteredNightCount: 2 });
  });

  it("maps no-op counts to honest outcomes", () => {
    expect(noRegistrationOutcomeFor({ registeredNightCount: 3, unregisteredNightCount: 0 })).toBe(
      "already-registered",
    );
    expect(noRegistrationOutcomeFor({ registeredNightCount: 0, unregisteredNightCount: 0 })).toBe("no-night");
  });
});

describe("Preview (testnet) DUST registration with a simulated registrar", () => {
  it("registers through a clearly labelled simulated registrar", async () => {
    const calls: unknown[] = [];
    const result = await registerPreviewDustSimulated(
      { registeredNightCount: 0, unregisteredNightCount: 2 },
      {
        kind: "simulated",
        register: async (input) => {
          calls.push(input);
          return "simulated-dust-registration-001";
        },
      },
    );
    expect(result.kind).toBe("simulated");
    expect(result.networkLabel).toBe("Preview (testnet)");
    expect(result.outcome).toBe("registered");
    expect(result.txId).toBe("simulated-dust-registration-001");
    expect(calls).toEqual([{ registeredNightCount: 0, unregisteredNightCount: 2 }]);
  });

  it("does not call the registrar when nothing is unregistered", async () => {
    let called = false;
    const result = await registerPreviewDustSimulated(
      { registeredNightCount: 1, unregisteredNightCount: 0 },
      {
        kind: "simulated",
        register: async () => {
          called = true;
          return "should-not-run";
        },
      },
    );
    expect(called).toBe(false);
    expect(result.outcome).toBe("already-registered");
    expect(result.txId).toBeUndefined();
  });

  it("reports no-night when the wallet holds no NIGHT at all", async () => {
    const result = await registerPreviewDustSimulated(
      { registeredNightCount: 0, unregisteredNightCount: 0 },
      { kind: "simulated", register: async () => "should-not-run" },
    );
    expect(result.outcome).toBe("no-night");
  });

  it("fails when the simulated registrar returns no transaction id", async () => {
    await expect(
      registerPreviewDustSimulated(
        { registeredNightCount: 0, unregisteredNightCount: 1 },
        { kind: "simulated", register: async () => null },
      ),
    ).rejects.toThrow(SendError);
  });
});
