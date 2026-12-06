import { describe, expect, it, vi } from "vitest";
import { type DeviceKeystore, unwrapDeviceShare, wrapDeviceShare } from "../src/device-keystore.js";

const walletId = "a".repeat(32);
const share = new Uint8Array(32).fill(23);
const envelope = { version: 1 as const, iv: btoa(String.fromCharCode(...new Uint8Array(12))), ciphertext: "A".repeat(64) };

function bridge(): DeviceKeystore {
  return {
    wrap: vi.fn(async () => ({ iv: envelope.iv, ciphertext: envelope.ciphertext })),
    unwrap: vi.fn(async () => ({ share: btoa(String.fromCharCode(...share)) })),
  };
}

describe("device share adapter", () => {
  it("returns a versioned envelope without the clear share", async () => {
    expect(await wrapDeviceShare(walletId, share, bridge())).toEqual(envelope);
  });

  it("passes the wallet ID and validated envelope to the native bridge", async () => {
    const plugin = bridge();
    expect(await unwrapDeviceShare(walletId, envelope, plugin)).toEqual(share);
    expect(plugin.unwrap).toHaveBeenCalledWith({ walletId, iv: envelope.iv, ciphertext: envelope.ciphertext });
  });

  it("rejects malformed input before invoking native authentication", async () => {
    const plugin = bridge();
    await expect(wrapDeviceShare(walletId, new Uint8Array(31), plugin)).rejects.toThrow();
    await expect(unwrapDeviceShare(walletId, { ...envelope, iv: "AAAA" }, plugin)).rejects.toThrow();
    expect(plugin.wrap).not.toHaveBeenCalled();
    expect(plugin.unwrap).not.toHaveBeenCalled();
  });

  it("does not fall back when native authentication fails", async () => {
    const plugin = { ...bridge(), unwrap: async () => { throw new Error("Authentication cancelled."); } };
    await expect(unwrapDeviceShare(walletId, envelope, plugin)).rejects.toThrow("Authentication cancelled.");
  });
});
