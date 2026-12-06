import { describe, expect, it, vi } from "vitest";
import { type DeviceKeystore, createAndroidDeviceShareProvider, getDeviceShare, unwrapDeviceShare, wrapDeviceShare } from "../src/device-keystore.js";

const walletId = "a".repeat(32);
const share = new Uint8Array(32).fill(23);
const envelope = { version: 1 as const, iv: btoa(String.fromCharCode(...new Uint8Array(12))), ciphertext: "A".repeat(64) };

function bridge(): DeviceKeystore {
  return {
    wrap: vi.fn(async () => ({ iv: envelope.iv, ciphertext: envelope.ciphertext })),
    unwrap: vi.fn(async () => ({ share: btoa(String.fromCharCode(...share)) })),
    getDeviceShare: vi.fn(async () => ({ share: btoa(String.fromCharCode(...share)) })),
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

describe("vault v2 device share access", () => {
  it("retrieves the existing share with its versioned envelope", async () => {
    const plugin = bridge();
    expect(await getDeviceShare(walletId, envelope, plugin)).toEqual(share);
    expect(plugin.getDeviceShare).toHaveBeenCalledWith({ walletId, iv: envelope.iv, ciphertext: envelope.ciphertext });
    expect(plugin.wrap).not.toHaveBeenCalled();
  });

  it("rejects a malformed envelope without prompting", async () => {
    const plugin = bridge();
    await expect(getDeviceShare(walletId, { ...envelope, ciphertext: "invalid" }, plugin)).rejects.toThrow();
    expect(plugin.getDeviceShare).not.toHaveBeenCalled();
  });

  it("propagates biometric invalidation without creating a replacement key", async () => {
    const plugin = bridge();
    const error = Object.assign(new Error("Biometric enrollment changed."), { code: "DEVICE_SHARE_KEY_INVALIDATED" });
    await expect(getDeviceShare(walletId, envelope, { getDeviceShare: async () => { throw error; } }))
      .rejects.toBe(error);
    expect(plugin.wrap).not.toHaveBeenCalled();
  });
});

describe("Android DeviceShareProvider for vault v2", () => {
  it("enroll wraps a fresh 32-byte share and read returns the unwrapped share", async () => {
    const plugin = bridge();
    const provider = createAndroidDeviceShareProvider(walletId, plugin);
    const enrolled = await provider.enroll();
    expect(enrolled.share).toHaveLength(32);
    expect(enrolled.envelope).toEqual(envelope);
    expect(await provider.read(envelope)).toEqual(share);
    expect(plugin.getDeviceShare).toHaveBeenCalledWith({ walletId, iv: envelope.iv, ciphertext: envelope.ciphertext });
  });
});
