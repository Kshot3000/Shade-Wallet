import { describe, expect, it } from "vitest";
import { copyAddress, qrDataUrl } from "../src/popup/qr.js";

const PREVIEW =
  "mn_addr_preview1j0rcj9rw78c5xkx7xuncrespl3tzrz6hdvmk207sg4uu8p9n4kcs2elgqu";
const OTHER =
  "mn_addr_preview16hw3laqds8ew9vplwfk7rxm3ge3kel953e2vdy95lf50ucakaqjqq773td";

describe("receive QR and copy-address", () => {
  it("builds a local PNG data URL for a Preview unshielded address", async () => {
    const url = await qrDataUrl(PREVIEW);
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
    expect(url.length).toBeGreaterThan(200);
    const other = await qrDataUrl(OTHER);
    expect(other).not.toBe(url);
  });

  it("copies the address through the provided clipboard and refuses an empty value", async () => {
    const written: string[] = [];
    await copyAddress(PREVIEW, {
      writeText: async (text) => {
        written.push(text);
      },
    });
    expect(written).toEqual([PREVIEW]);
    await expect(
      copyAddress("", { writeText: async () => undefined }),
    ).rejects.toThrow(/No address/);
  });
});
