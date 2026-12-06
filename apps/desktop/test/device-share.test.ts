import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DpapiDeviceShareProvider,
  clearEnvelope,
  loadEnvelope,
  saveEnvelope,
  type DeviceShareEnvelope,
  type SafeStorageLike,
} from "../src/device-share.js";

/**
 * Mock of Electron's safeStorage: a reversible "DPAPI-like" wrapper.
 * Real DPAPI blobs are opaque; this mock keeps the same call surface so
 * the provider logic is exercised off-Windows.
 */
function mockSafeStorage(options: { available?: boolean } = {}): SafeStorageLike & {
  available: boolean;
} {
  const safe = {
    available: options.available ?? true,
    isEncryptionAvailable(): boolean {
      return safe.available;
    },
    encryptString(plainText: string): Buffer {
      if (!safe.available) throw new Error("encryption unavailable");
      return Buffer.from(`MOCKDPAPI:${plainText}`, "utf8");
    },
    decryptString(encrypted: Buffer): string {
      if (!safe.available) throw new Error("encryption unavailable");
      const text = encrypted.toString("utf8");
      if (!text.startsWith("MOCKDPAPI:")) throw new Error("not a wrapped blob");
      return text.slice("MOCKDPAPI:".length);
    },
  };
  return safe;
}

let tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  tempDirs = [];
});

function tempPath(name = "device-share.json"): string {
  const dir = mkdtempSync(join(tmpdir(), "shade-device-share-"));
  tempDirs.push(dir);
  return join(dir, name);
}

describe("DpapiDeviceShareProvider", () => {
  it("enroll produces a fresh 32-byte share and a version-1 envelope", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage());
    const { share, envelope } = await provider.enroll();
    expect(share).toBeInstanceOf(Uint8Array);
    expect(share.length).toBe(32);
    expect(envelope.version).toBe(1);
    expect(envelope.iv).toBe("");
    expect(typeof envelope.ciphertext).toBe("string");
    // The envelope carries only the wrapped blob — never the raw share.
    expect(Object.keys(envelope).sort()).toEqual(["ciphertext", "iv", "version"]);
  });

  it("enroll produces distinct shares per call", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage());
    const a = await provider.enroll();
    const b = await provider.enroll();
    expect(Buffer.from(a.share).equals(Buffer.from(b.share))).toBe(false);
  });

  it("read round-trips the enrolled share", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage());
    const { share, envelope } = await provider.enroll();
    const readBack = await provider.read(envelope);
    expect(Buffer.from(readBack).equals(Buffer.from(share))).toBe(true);
  });

  it("enroll throws when encryption is unavailable", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage({ available: false }));
    await expect(provider.enroll()).rejects.toThrow(/DPAPI/);
  });

  it("read throws when encryption is unavailable", async () => {
    const safe = mockSafeStorage();
    const provider = new DpapiDeviceShareProvider(safe);
    const { envelope } = await provider.enroll();
    safe.available = false;
    await expect(provider.read(envelope)).rejects.toThrow(/DPAPI/);
  });

  it("read rejects an unknown envelope version", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage());
    const bad = { version: 2 as unknown as 1, iv: "", ciphertext: "x" };
    await expect(provider.read(bad)).rejects.toThrow(/version/i);
  });

  it("read rejects a corrupt ciphertext without crashing", async () => {
    const provider = new DpapiDeviceShareProvider(mockSafeStorage());
    await expect(
      provider.read({ version: 1, iv: "", ciphertext: Buffer.from("garbage").toString("base64") }),
    ).rejects.toThrow(/corrupt/i);
  });

  it("read rejects an envelope whose share is the wrong length", async () => {
    const safe = mockSafeStorage();
    // Wrap a short payload so decryption succeeds but the share is not 32 bytes.
    const shortBlob = safe.encryptString(Buffer.from("too-short").toString("base64"));
    const provider = new DpapiDeviceShareProvider(safe);
    await expect(
      provider.read({ version: 1, iv: "", ciphertext: Buffer.from(shortBlob).toString("base64") }),
    ).rejects.toThrow(/length/i);
  });
});

describe("device share envelope persistence", () => {
  it("saves and loads an envelope round-trip", () => {
    const path = tempPath();
    const envelope: DeviceShareEnvelope = { version: 1, iv: "", ciphertext: "YWJj" };
    saveEnvelope(path, envelope);
    expect(existsSync(path)).toBe(true);
    expect(loadEnvelope(path)).toEqual(envelope);
    // The file holds only the envelope JSON.
    const raw = JSON.parse(readFileSync(path, "utf8"));
    expect(Object.keys(raw).sort()).toEqual(["ciphertext", "iv", "version"]);
  });

  it("loadEnvelope returns null when no envelope exists", () => {
    expect(loadEnvelope(tempPath())).toBeNull();
  });

  it("loadEnvelope returns null on corrupt JSON", () => {
    const path = tempPath();
    writeFileSync(path, "{not json");
    expect(loadEnvelope(path)).toBeNull();
  });

  it("loadEnvelope returns null on a wrong-version envelope", () => {
    const path = tempPath();
    writeFileSync(path, JSON.stringify({ version: 99, iv: "", ciphertext: "x" }));
    expect(loadEnvelope(path)).toBeNull();
  });

  it("clearEnvelope removes the file", () => {
    const path = tempPath();
    saveEnvelope(path, { version: 1, iv: "", ciphertext: "YWJj" });
    clearEnvelope(path);
    expect(existsSync(path)).toBe(false);
    // Clearing twice is a no-op, not an error.
    clearEnvelope(path);
  });
});