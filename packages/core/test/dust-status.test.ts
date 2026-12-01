import { describe, expect, it } from "vitest";
import { isNightTokenType } from "../src/balances.js";
import {
  DUST_NIGHT_RATIO_PER_SUBUNIT,
  DUST_SUBUNITS_PER_UNIT,
  asDustNightUtxo,
  dustBatteryLevel,
  formatDustAmount,
  registrationLabel,
  summarizeDustStatus,
} from "../src/dust-status.js";

const NIGHT = "0000000000000000000000000000000000000000000000000000000000000000";
const ctime = new Date("2026-11-30T11:16:00.000Z");

const registeredCoin = {
  utxo: {
    type: NIGHT,
    value: 5_000_000_000n,
    owner: "aa",
    intentHash: "bb",
    outputNo: 0,
  },
  meta: { ctime, registeredForDustGeneration: true },
};

const unregisteredCoin = {
  utxo: {
    type: NIGHT,
    value: 5_000_000_000n,
    owner: "aa",
    intentHash: "bb",
    outputNo: 0,
  },
  meta: { ctime, registeredForDustGeneration: false },
};

describe("DUST amounts and Night coin mapping", () => {
  it("formats specks using 15-decimal DUST units from ledger-v9 rates", () => {
    expect(DUST_NIGHT_RATIO_PER_SUBUNIT * 1_000_000n).toBe(5n * DUST_SUBUNITS_PER_UNIT);
    expect(formatDustAmount(0n)).toBe("0 DUST");
    expect(formatDustAmount(DUST_SUBUNITS_PER_UNIT)).toBe("1 DUST");
    expect(formatDustAmount(5n * DUST_SUBUNITS_PER_UNIT)).toBe("5 DUST");
    expect(formatDustAmount(124_000_000_000_000n)).toBe("0.124 DUST");
    expect(isNightTokenType(NIGHT)).toBe(true);
  });

  it("flattens an unshielded { utxo, meta } coin for the dust wallet APIs", () => {
    const flat = asDustNightUtxo(registeredCoin);
    expect(flat.registeredForDustGeneration).toBe(true);
    expect(flat.ctime.toISOString()).toBe(ctime.toISOString());
    expect(flat.value).toBe(5_000_000_000n);
    expect(flat.type).toBe(NIGHT);
    expect(asDustNightUtxo(flat)).toEqual(flat);
  });
});

describe("DUST status summarizer", () => {
  it("reports registered Night, spendable DUST, and generation progress toward cap", () => {
    const now = new Date("2026-11-30T12:16:00.000Z");
    const capAt = new Date("2026-12-07T11:16:15.000Z");
    const status = summarizeDustStatus({
      nightCoins: [registeredCoin],
      spendable: 0n,
      walletCoinCount: 0,
      now,
      estimate: (coins) => {
        expect(coins[0]?.registeredForDustGeneration).toBe(true);
        expect(coins[0]?.ctime.toISOString()).toBe(ctime.toISOString());
        const coin = coins[0];
        if (!coin) throw new Error("expected a mapped coin");
        return [
          {
            utxo: coin,
            dust: {
              generatedNow: 148_805_833_188_657_600n,
              maxCap: 25_000_000_000_000_000_000n,
              rate: 41_334_953_663_516n,
              maxCapReachedAt: capAt,
            },
          },
        ];
      },
    });
    expect(status.kind).toBe("testnet");
    expect(status.networkLabel).toBe("Preview (testnet)");
    expect(status.registration).toBe("registered");
    expect(status.registeredNightCount).toBe(1);
    expect(status.unregisteredNightCount).toBe(0);
    expect(status.spendable).toBe("0");
    expect(status.generation?.generatedNow).toBe("148805833188657600");
    expect(status.generation?.maxCapReachedAt).toBe(capAt.toISOString());
    expect(status.generation?.etaToCapSeconds).toBe(
      Math.ceil((capAt.getTime() - now.getTime()) / 1000),
    );
    expect(status.generation?.percentToCap).toBeGreaterThan(0);
    expect(status.generation?.percentToCap).toBeLessThan(1);
    expect(registrationLabel(status.registration)).toMatch(/Registered/);
  });

  it("labels unregistered and mixed Night, and no-night wallets", () => {
    expect(summarizeDustStatus({ nightCoins: [unregisteredCoin] }).registration).toBe(
      "unregistered",
    );
    expect(
      summarizeDustStatus({ nightCoins: [registeredCoin, unregisteredCoin] }).registration,
    ).toBe("mixed");
    expect(summarizeDustStatus({}).registration).toBe("no-night");
  });
});

describe("DUST battery level", () => {
  const gen = (percentToCap: number | null) => ({
    generatedNow: "0",
    maxCap: "100",
    rate: null,
    maxCapReachedAt: null,
    etaToCapSeconds: null,
    percentToCap,
  });

  it("reports unknown, never empty, when generation data has not synced", () => {
    const level = dustBatteryLevel({ registration: "registered", generation: null });
    expect(level.state).toBe("unknown");
    expect(level.percent).toBeNull();
  });

  it("reports not-generating with no level for a wallet with no tNIGHT", () => {
    const level = dustBatteryLevel({ registration: "no-night", generation: null });
    expect(level.state).toBe("not-generating");
    expect(level.percent).toBeNull();
  });

  it("reports not-generating for unregistered tNIGHT even with a projection", () => {
    const level = dustBatteryLevel({ registration: "unregistered", generation: gen(0) });
    expect(level.state).toBe("not-generating");
    expect(level.percent).toBe(0);
  });

  it("classifies empty, charging, mixed, and full levels and clamps outliers", () => {
    expect(dustBatteryLevel({ registration: "registered", generation: gen(0) }).state).toBe("empty");
    expect(dustBatteryLevel({ registration: "registered", generation: gen(42.5) })).toMatchObject({
      state: "charging",
      percent: 42.5,
    });
    expect(dustBatteryLevel({ registration: "mixed", generation: gen(10) }).label).toMatch(/some tNIGHT/i);
    expect(dustBatteryLevel({ registration: "registered", generation: gen(100) }).state).toBe("full");
    expect(dustBatteryLevel({ registration: "registered", generation: gen(140) }).percent).toBe(100);
    expect(dustBatteryLevel({ registration: "registered", generation: gen(-5) }).percent).toBe(0);
  });
});
