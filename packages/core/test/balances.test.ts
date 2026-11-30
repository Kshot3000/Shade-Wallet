import { describe, expect, it } from "vitest";

import {
  balanceSnapshotFromState,
  sumCoinsByType,
  summarizeDustRegistration,
} from "../src/balances.js";

const NIGHT = "night-token-type";
const OTHER = "other-token-type";

describe("sumCoinsByType", () => {
  it("sums coins per token type", () => {
    expect(
      sumCoinsByType([
        { type: NIGHT, value: 5n },
        { type: NIGHT, value: 7n },
        { type: OTHER, value: 3n },
      ]),
    ).toEqual({ [NIGHT]: 12n, [OTHER]: 3n });
  });

  it("returns an empty map for no coins", () => {
    expect(sumCoinsByType([])).toEqual({});
  });
});

describe("summarizeDustRegistration", () => {
  it("reports no-night for a wallet holding no NIGHT UTxOs", () => {
    const summary = summarizeDustRegistration([]);
    expect(summary.status).toBe("no-night");
    expect(summary.nightUtxoCount).toBe(0);
    expect(summary.explanation).toContain("holds no NIGHT yet");
  });

  it("reports registered when every NIGHT UTxO is registered", () => {
    const summary = summarizeDustRegistration([
      { registeredForDustGeneration: true },
      { registeredForDustGeneration: true },
    ]);
    expect(summary.status).toBe("registered");
    expect(summary.registeredCount).toBe(2);
    expect(summary.unregisteredCount).toBe(0);
  });

  it("reports unregistered when no NIGHT UTxO is registered", () => {
    const summary = summarizeDustRegistration([
      { registeredForDustGeneration: false },
    ]);
    expect(summary.status).toBe("unregistered");
    expect(summary.explanation).toContain("not registered for DUST generation");
  });

  it("reports partially-registered for a mix", () => {
    const summary = summarizeDustRegistration([
      { registeredForDustGeneration: true },
      { registeredForDustGeneration: false },
      { registeredForDustGeneration: false },
    ]);
    expect(summary.status).toBe("partially-registered");
    expect(summary.registeredCount).toBe(1);
    expect(summary.unregisteredCount).toBe(2);
  });
});

describe("balanceSnapshotFromState", () => {
  it("keeps unshielded, shielded, and DUST balances separate", () => {
    const snapshot = balanceSnapshotFromState(
      {
        isSynced: true,
        unshieldedAvailable: { [NIGHT]: 100n },
        unshieldedPending: { [NIGHT]: 4n },
        shieldedAvailable: { [NIGHT]: 40n },
        shieldedPending: {},
        dustAvailableSpecks: 12345n,
        nightUtxos: [{ registeredForDustGeneration: true }],
      },
      {
        networkId: "preview",
        label: "Preview (testnet)",
        takenAt: new Date("2026-11-30T00:00:00.000Z"),
      },
    );
    expect(snapshot.networkId).toBe("preview");
    expect(snapshot.label).toBe("Preview (testnet)");
    expect(snapshot.synced).toBe(true);
    expect(snapshot.unshielded.available[NIGHT]).toBe(100n);
    expect(snapshot.unshielded.pending[NIGHT]).toBe(4n);
    expect(snapshot.shielded.available[NIGHT]).toBe(40n);
    expect(snapshot.dustAvailableSpecks).toBe(12345n);
    expect(snapshot.dustRegistration.status).toBe("registered");
    expect(snapshot.takenAt).toBe("2026-11-30T00:00:00.000Z");
  });

  it("does not mutate the source balance maps", () => {
    const available = { [NIGHT]: 1n };
    const snapshot = balanceSnapshotFromState(
      {
        isSynced: false,
        unshieldedAvailable: available,
        unshieldedPending: {},
        shieldedAvailable: {},
        shieldedPending: {},
        dustAvailableSpecks: 0n,
        nightUtxos: [],
      },
      { networkId: "preview", label: "Preview (testnet)" },
    );
    snapshot.unshielded.available[NIGHT] = 999n;
    expect(available[NIGHT]).toBe(1n);
    expect(snapshot.synced).toBe(false);
  });
});
