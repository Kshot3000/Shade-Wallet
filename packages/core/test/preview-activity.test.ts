import { describe, expect, it } from "vitest";
import { summarizePreviewActivity } from "../src/preview-activity.js";

describe("Preview (testnet) activity history", () => {
  it("maps facade history entries into newest-first Preview rows", () => {
    const rows = summarizePreviewActivity([
      {
        hash: "aa".repeat(32),
        identifiers: ["00abc"],
        status: "SUCCESS",
        timestamp: new Date("2026-11-30T10:57:30.000Z"),
        fees: 0n,
        lifecycle: {
          status: "finalized",
          finalizedBlock: {
            hash: "bb".repeat(32),
            height: 336285,
            timestamp: new Date("2026-11-30T10:57:30.000Z"),
          },
        },
        unshielded: {
          createdUtxos: [{ value: 5_000_000_000n }],
          spentUtxos: [],
        },
      },
      {
        hash: "cc".repeat(32),
        identifiers: [],
        status: "SUCCESS",
        timestamp: new Date("2026-11-30T11:16:00.000Z"),
        lifecycle: {
          status: "finalized",
          finalizedBlock: { hash: "dd".repeat(32), height: 336470 },
        },
        unshielded: {
          createdUtxos: [{ value: 5_000_000_000n }],
          spentUtxos: [{ value: 5_000_000_000n }],
        },
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.kind).toBe("testnet");
    expect(rows[0]?.networkLabel).toBe("Preview (testnet)");
    expect(rows[0]?.hash).toBe("cc".repeat(32));
    expect(rows[0]?.blockHeight).toBe(336470);
    expect(rows[0]?.unshieldedCreated).toBe("5000000000");
    expect(rows[1]?.blockHeight).toBe(336285);
    expect(rows[1]?.identifiers).toEqual(["00abc"]);
  });

  it("caps the list at the requested limit", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({
      hash: String(i),
      timestamp: new Date(Date.UTC(2026, 10, 30, 0, i)),
      lifecycle: { status: "finalized" as const },
    }));
    expect(summarizePreviewActivity(entries, { limit: 3 })).toHaveLength(3);
    expect(summarizePreviewActivity(entries, { limit: 3 })[0]?.hash).toBe("4");
  });
});
