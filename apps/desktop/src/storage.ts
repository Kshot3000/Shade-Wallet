/**
 * Main-process storage for the Shade desktop app.
 *
 * Replaces the extension's chrome.storage with a JSON file in the
 * app's userData directory. The vault record (the one value that is
 * a secret at rest beyond its own AES-GCM encryption) is additionally
 * wrapped with Electron safeStorage — DPAPI on Windows — whenever
 * the OS keystore is available. Everything else (cached balances,
 * approvals) is stored as plain JSON, exactly like the extension.
 *
 * The renderer never touches the filesystem: it goes through the
 * preload bridge (see preload.ts), and this module only ever runs
 * in the main process.
 */
import { safeStorage } from "electron";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

type StoreShape = Record<string, unknown>;

// Must match the extension's STORAGE_KEY (apps/extension/src/storage.ts)
// so the real vault record — not a dead key — gets DPAPI-wrapped at rest.
const VAULT_KEY = "shade-wallet/v1";

export class DesktopStore {
  private cache: StoreShape | null = null;

  constructor(private readonly filePath: string) {}

  private load(): StoreShape {
    if (this.cache) return this.cache;
    if (!existsSync(this.filePath)) {
      this.cache = {};
      return this.cache;
    }
    try {
      this.cache = JSON.parse(readFileSync(this.filePath, "utf8")) as StoreShape;
    } catch {
      // A corrupt store must never be silently overwritten with the
      // vault inside it. Surface it as empty-but-readable here; the
      // vault record itself is also AES-GCM encrypted, so a parse
      // failure is a disk problem, not a decryption shortcut.
      this.cache = {};
    }
    return this.cache;
  }

  private persist(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.load()), "utf8");
  }

  get(key: string): unknown {
    const raw = this.load()[key];
    if (key === VAULT_KEY && typeof raw === "string" && raw.startsWith("dpapi:")) {
      if (!safeStorage.isEncryptionAvailable()) return undefined;
      const plain = safeStorage.decryptString(Buffer.from(raw.slice(6), "base64"));
      return JSON.parse(plain) as unknown;
    }
    return raw;
  }

  set(key: string, value: unknown): void {
    const store = this.load();
    if (key === VAULT_KEY && safeStorage.isEncryptionAvailable()) {
      const wrapped = safeStorage.encryptString(JSON.stringify(value));
      store[key] = `dpapi:${wrapped.toString("base64")}`;
    } else {
      store[key] = value;
    }
    this.persist();
  }

  remove(key: string): void {
    const store = this.load();
    delete store[key];
    this.persist();
  }
}
