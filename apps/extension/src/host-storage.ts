import type { WalletBalances } from "@shade-wallet/core";
import type { ApprovedConnection } from "./connector/host.js";
import {
  APPROVALS_KEY,
  BALANCES_KEY,
  ChromeWalletStore,
  STORAGE_KEY,
  type StoredWallet,
  type WalletStore,
} from "./storage.js";

/**
 * Host adapter — one popup bundle, two hosts.
 *
 * The Electron desktop shell (apps/desktop) loads this same popup
 * bundle. Its preload script (apps/desktop/src/preload.ts) exposes a
 * minimal `window.shadeStorage` bridge with the same get/set/remove
 * shape as chrome.storage.local, backed by the main-process DPAPI-wrapped
 * JSON store. This module picks the right WalletStore for the host it
 * runs in:
 *
 *   - desktop renderer  -> DesktopWalletStore (window.shadeStorage)
 *   - extension popup   -> ChromeWalletStore  (chrome.storage.local)
 *
 * The controller (ExtensionWallet) is host-agnostic: it only ever sees
 * the WalletStore interface, so no crypto, vault, or unlock-order code
 * changes with the host.
 */

/** Contract exposed by the Electron preload bridge (apps/desktop/src/preload.ts). */
export type ShadeStorageBridge = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
};

declare global {
  interface Window {
    shadeStorage?: ShadeStorageBridge;
  }
}

/** WalletStore backed by the Electron preload bridge (desktop shell). */
export class DesktopWalletStore implements WalletStore {
  #bridge: ShadeStorageBridge;

  constructor(bridge: ShadeStorageBridge) {
    this.#bridge = bridge;
  }

  async read(): Promise<StoredWallet | null> {
    const value = await this.#bridge.get(STORAGE_KEY);
    return (value as StoredWallet | null | undefined) ?? null;
  }

  async write(record: StoredWallet): Promise<void> {
    await this.#bridge.set(STORAGE_KEY, record);
  }

  async clear(): Promise<void> {
    await this.#bridge.remove(STORAGE_KEY);
    await this.#bridge.remove(BALANCES_KEY);
    await this.#bridge.remove(APPROVALS_KEY);
  }

  async readBalances(): Promise<WalletBalances | null> {
    const value = await this.#bridge.get(BALANCES_KEY);
    return (value as WalletBalances | null | undefined) ?? null;
  }

  async writeBalances(balances: WalletBalances | null): Promise<void> {
    if (balances === null) {
      await this.#bridge.remove(BALANCES_KEY);
      return;
    }
    await this.#bridge.set(BALANCES_KEY, balances);
  }

  async readApprovals(): Promise<ApprovedConnection[]> {
    const value = await this.#bridge.get(APPROVALS_KEY);
    return (value as ApprovedConnection[] | null | undefined) ?? [];
  }

  async writeApprovals(approvals: ApprovedConnection[]): Promise<void> {
    await this.#bridge.set(APPROVALS_KEY, approvals);
  }
}

/** Returns the desktop preload bridge when running in the Electron shell. */
export function detectBridge(): ShadeStorageBridge | null {
  const w = globalThis as { window?: { shadeStorage?: ShadeStorageBridge } };
  return w.window?.shadeStorage ?? null;
}

/** Picks the WalletStore for the host this code runs in. */
export function createWalletStore(): WalletStore {
  const bridge = detectBridge();
  return bridge ? new DesktopWalletStore(bridge) : new ChromeWalletStore();
}