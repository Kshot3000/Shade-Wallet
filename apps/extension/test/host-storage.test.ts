import { afterEach, describe, expect, it } from "vitest";
import { encryptVault, type WalletBalances } from "@shade-wallet/core";
import {
  APPROVALS_KEY,
  BALANCES_KEY,
  ChromeWalletStore,
  STORAGE_KEY,
  type StoredWallet,
} from "../src/storage.js";
import {
  DesktopWalletStore,
  createWalletStore,
  detectBridge,
  type ShadeStorageBridge,
} from "../src/host-storage.js";

import { TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/** In-memory fake of the Electron preload bridge (window.shadeStorage). */
function fakeBridge(): ShadeStorageBridge & {
  calls: string[];
  data: Map<string, unknown>;
} {
  const data = new Map<string, unknown>();
  const calls: string[] = [];
  return {
    calls,
    data,
    async get(key: string) {
      calls.push(`get:${key}`);
      return data.get(key);
    },
    async set(key: string, value: unknown) {
      calls.push(`set:${key}`);
      data.set(key, structuredClone(value));
    },
    async remove(key: string) {
      calls.push(`remove:${key}`);
      data.delete(key);
    },
  };
}

async function testRecord(): Promise<StoredWallet> {
  const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    testOnlyKdf: { N: 1024 },
  });
  return { vault, backupConfirmed: true, networkId: "preview" };
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("DesktopWalletStore (Electron preload bridge)", () => {
  it("read() returns null on an empty bridge", async () => {
    const store = new DesktopWalletStore(fakeBridge());
    expect(await store.read()).toBeNull();
  });

  it("write() then read() round-trips the vault record under STORAGE_KEY", async () => {
    const bridge = fakeBridge();
    const store = new DesktopWalletStore(bridge);
    const record = await testRecord();
    await store.write(record);
    expect(bridge.data.has(STORAGE_KEY)).toBe(true);
    expect(await store.read()).toEqual(record);
  });

  it("clear() removes the vault, balances and approvals keys", async () => {
    const bridge = fakeBridge();
    const store = new DesktopWalletStore(bridge);
    await store.write(await testRecord());
    await store.writeBalances({} as WalletBalances);
    await store.writeApprovals([
      { origin: "https://example.test" } as never,
    ]);
    await store.clear();
    expect(bridge.data.size).toBe(0);
    for (const key of [STORAGE_KEY, BALANCES_KEY, APPROVALS_KEY]) {
      expect(bridge.calls).toContain(`remove:${key}`);
    }
  });

  it("balances pass through the bridge; null removes the key", async () => {
    const bridge = fakeBridge();
    const store = new DesktopWalletStore(bridge);
    const balances = { synced: true, asOf: "2026-12-06T00:00:00Z" } as WalletBalances;
    await store.writeBalances(balances);
    expect(await store.readBalances()).toEqual(balances);
    await store.writeBalances(null);
    expect(bridge.data.has(BALANCES_KEY)).toBe(false);
    expect(await store.readBalances()).toBeNull();
  });

  it("approvals default to an empty list and round-trip", async () => {
    const store = new DesktopWalletStore(fakeBridge());
    expect(await store.readApprovals()).toEqual([]);
    const approvals = [{ origin: "https://example.test" }] as never;
    await store.writeApprovals(approvals);
    expect(await store.readApprovals()).toEqual(approvals);
  });
});

describe("host detection", () => {
  it("detectBridge() is null outside the Electron shell", () => {
    expect(detectBridge()).toBeNull();
  });

  it("detectBridge() returns window.shadeStorage when the preload exposed it", () => {
    const bridge = fakeBridge();
    (globalThis as { window?: unknown }).window = { shadeStorage: bridge };
    expect(detectBridge()).toBe(bridge);
  });

  it("createWalletStore() picks DesktopWalletStore on the desktop shell", () => {
    (globalThis as { window?: unknown }).window = { shadeStorage: fakeBridge() };
    expect(createWalletStore()).toBeInstanceOf(DesktopWalletStore);
  });

  it("createWalletStore() falls back to ChromeWalletStore in the extension", () => {
    expect(createWalletStore()).toBeInstanceOf(ChromeWalletStore);
  });
});