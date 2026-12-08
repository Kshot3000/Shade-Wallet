import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * GROK-SHADE-37 — display-string pin for the popup surfaces named in
 * docs/THREAT_MODEL.md ("Clipboard and address poisoning"): the send
 * confirmation and the receive screen carry the FULL recipient /
 * own address, including its network prefix. Any truncation must
 * keep a unique prefix and suffix; today there is no truncation at
 * all, and this test fails if one is introduced silently. It reads
 * the popup source (the popup render functions are not exported),
 * in the same source-pin style as packages/core/test/pq-audit.test.ts.
 */
const popupSource = readFileSync(join(__dirname, "..", "src", "popup", "popup.ts"), "utf8");

describe("popup address display (GROK-SHADE-37)", () => {
  it("send confirmation interpolates the complete recipient address", () => {
    expect(popupSource).toContain(
      '<div class="confirm-row"><span>To</span><div class="origin">${escapeHtml(sendDraft.to)}</div></div>',
    );
    expect(popupSource).toContain(
      '<div class="confirm-row"><span>To</span><div class="origin">${escapeHtml(sent?.to ?? "")}</div></div>',
    );
  });

  it("receive screen interpolates the complete own address", () => {
    expect(popupSource).toContain('${escapeHtml(addr ?? "Unavailable")}');
  });

  it("no string truncation is applied anywhere in the popup or QR/clipboard helper", () => {
    const qrSource = readFileSync(join(__dirname, "..", "src", "popup", "qr.ts"), "utf8");
    for (const source of [popupSource, qrSource]) {
      expect(source).not.toMatch(/\.slice\(/);
      expect(source).not.toMatch(/\.substring\(/);
      expect(source).not.toMatch(/\.substr\(/);
    }
  });
});
