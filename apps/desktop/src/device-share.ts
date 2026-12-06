/**
 * DPAPI-backed device share — the Windows desktop implementation of the
 * core `DeviceShareProvider` contract (packages/core/src/vault-v2.ts).
 *
 * Victor's vault-v2 handoff (GROK-SHADE-33, MOBILE_TO_PC.md): the PC side
 * wraps a random 32-byte device share with Electron `safeStorage`
 * (DPAPI on Windows, TPM-backed when available) and persists only the
 * opaque envelope next to the vault. The raw share is returned to the
 * caller in memory for key derivation and is NEVER logged or written to
 * disk — the same discipline as the Android Keystore provider.
 *
 * apps/desktop deliberately has zero runtime dependencies (it is not an
 * npm workspace member), so the core types are mirrored structurally
 * here; they are shape-compatible with `DeviceShareEnvelope` /
 * `DeviceShareProvider` from @shade-wallet/core. The extension-side
 * adapter (which imports core directly) wires the renderer to these IPC
 * handlers — see main.ts `registerDeviceShareIpc`.
 *
 * safeStorage has no IV concept (DPAPI manages its own entropy), so the
 * envelope carries `iv: ""` and the ciphertext is the base64 DPAPI blob.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

/** Structural mirror of core's `DeviceShareEnvelope` (version 1). */
export type DeviceShareEnvelope = { version: 1; iv: string; ciphertext: string };

/** Structural mirror of core's `DeviceShareProvider`. */
export type DeviceShareProvider = {
  /** Create a fresh random 32-byte share and an envelope the host can persist. */
  enroll(): Promise<{ share: Uint8Array; envelope: DeviceShareEnvelope }>;
  /** Read the share back from a stored envelope (may require user authentication). */
  read(envelope: DeviceShareEnvelope): Promise<Uint8Array>;
};

/** The slice of Electron's `safeStorage` API this provider uses (injectable for tests). */
export type SafeStorageLike = {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
};

const SHARE_LENGTH = 32;

/**
 * DPAPI device share provider. `safeStorage` is injected so unit tests
 * can run off-Windows; production wiring passes Electron's safeStorage.
 */
export class DpapiDeviceShareProvider implements DeviceShareProvider {
  #safe: SafeStorageLike;

  constructor(safe: SafeStorageLike) {
    this.#safe = safe;
  }

  async enroll(): Promise<{ share: Uint8Array; envelope: DeviceShareEnvelope }> {
    if (!this.#safe.isEncryptionAvailable()) {
      throw new Error(
        "Windows encryption (DPAPI) is not available on this machine; the device share cannot be protected.",
      );
    }
    const share = new Uint8Array(randomBytes(SHARE_LENGTH));
    const blob = this.#safe.encryptString(Buffer.from(share).toString("base64"));
    // DPAPI manages its own entropy — no IV to record.
    const envelope: DeviceShareEnvelope = {
      version: 1,
      iv: "",
      ciphertext: Buffer.from(blob).toString("base64"),
    };
    return { share, envelope };
  }

  async read(envelope: DeviceShareEnvelope): Promise<Uint8Array> {
    if (!envelope || envelope.version !== 1) {
      throw new Error("Unknown device share envelope version.");
    }
    if (!this.#safe.isEncryptionAvailable()) {
      throw new Error(
        "Windows encryption (DPAPI) is not available on this machine; the device share cannot be read.",
      );
    }
    let share: Buffer;
    try {
      const blob = Buffer.from(envelope.ciphertext, "base64");
      share = Buffer.from(this.#safe.decryptString(blob), "base64");
    } catch {
      throw new Error("The device share envelope is corrupt and could not be decrypted.");
    }
    if (share.length !== SHARE_LENGTH) {
      throw new Error("The device share envelope is corrupt (unexpected share length).");
    }
    return new Uint8Array(share);
  }
}

/**
 * Envelope persistence — the opaque envelope lives in its own JSON file
 * next to the vault store (userData/device-share.json). Only the wrapped
 * envelope is ever written; the raw share never touches disk here.
 */
export function saveEnvelope(path: string, envelope: DeviceShareEnvelope): void {
  writeFileSync(path, JSON.stringify(envelope), { mode: 0o600 });
}

export function loadEnvelope(path: string): DeviceShareEnvelope | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as DeviceShareEnvelope;
    if (!parsed || parsed.version !== 1 || typeof parsed.ciphertext !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearEnvelope(path: string): void {
  if (existsSync(path)) rmSync(path);
}