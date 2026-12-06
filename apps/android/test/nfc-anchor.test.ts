import { describe, expect, it, vi } from "vitest";
import { androidNfcAnchor } from "../src/nfc-anchor.js";
import type { ZoneDecision } from "../src/score-zone.js";

const zone = { latitude: 0, longitude: 0, radiusMeters: 100 };
const envelope = { version: 1 as const, iv: "encrypted-iv", ciphertext: "encrypted-hash" };

function fixture() {
  const hash = new Uint8Array(32).fill(17);
  const reader = { scan: vi.fn(async () => ({ hash: btoa(String.fromCharCode(...hash)) })) };
  const wrap = vi.fn(async () => envelope);
  const unwrap = vi.fn(async () => new Uint8Array(hash));
  const check = vi.fn(async (): Promise<ZoneDecision> => ({ allowed: true, confidence: "weak", developerOptionsEnabled: false }));
  return { hash, reader, wrap, unwrap, check, anchor: androidNfcAnchor({ reader, wrap, unwrap, check }) };
}

describe("NFC anchor", () => {
  it("keeps only an encrypted hash envelope associated with the vault", async () => {
    const { anchor, wrap, hash } = fixture();
    const record = await anchor.enroll(zone);
    expect(record.encryptedHash).toEqual(envelope);
    expect(JSON.stringify(record)).not.toContain(btoa(String.fromCharCode(...hash)));
    expect(wrap).toHaveBeenCalledOnce();
  });

  it("cannot scan when the location gate fails", async () => {
    const { anchor, reader, check } = fixture();
    check.mockResolvedValueOnce({ allowed: false, reason: "mock-location" });
    await expect(anchor.enroll(zone)).rejects.toThrow(/Shade Zone/);
    expect(reader.scan).not.toHaveBeenCalled();
  });

  it("matches the enrolled hash and rejects an unrelated tag", async () => {
    const { anchor, reader } = fixture();
    const record = await anchor.enroll(zone);
    expect(await anchor.matches(zone, record)).toBe(true);
    reader.scan.mockResolvedValueOnce({ hash: "A".repeat(43) + "=" });
    expect(await anchor.matches(zone, record)).toBe(false);
  });

  it("does not establish an anchor when location is lost after the tag scan", async () => {
    const { anchor, check } = fixture();
    check.mockResolvedValueOnce({ allowed: true, confidence: "weak", developerOptionsEnabled: false });
    check.mockResolvedValueOnce({ allowed: false, reason: "outside-zone" });
    await expect(anchor.enroll(zone)).rejects.toThrow(/Shade Zone/);
  });
});
