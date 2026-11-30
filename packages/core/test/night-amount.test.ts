import { describe, expect, it } from "vitest";
import {
  NIGHT_SUBUNITS_PER_UNIT,
  formatNightAmount,
  parseNightAmount,
} from "../src/balances.js";

describe("tNIGHT amounts", () => {
  it("parses whole and fractional tNIGHT into 6-decimal subunits", () => {
    expect(parseNightAmount("1")).toBe(NIGHT_SUBUNITS_PER_UNIT);
    expect(parseNightAmount("5000")).toBe(5_000_000_000n);
    expect(parseNightAmount("0.5")).toBe(500_000n);
    expect(parseNightAmount("1,000.25")).toBe(1_000_250_000n);
  });

  it("refuses empty, negative, and over-precise amounts", () => {
    expect(() => parseNightAmount("")).toThrow(/tNIGHT amount/);
    expect(() => parseNightAmount("0")).toThrow(/greater than zero/);
    expect(() => parseNightAmount("-1")).toThrow(/non-negative/);
    expect(() => parseNightAmount("1.1234567")).toThrow(/6 decimal/);
  });

  it("formats subunits back to tNIGHT", () => {
    expect(formatNightAmount(5_000_000_000n)).toBe("5,000 tNIGHT");
    expect(formatNightAmount(1_500_000n)).toBe("1.5 tNIGHT");
    expect(formatNightAmount("250000")).toBe("0.25 tNIGHT");
  });
});
