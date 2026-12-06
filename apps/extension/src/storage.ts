import type { EncryptedVaultAny, WalletBalances } from "@shade-wallet/core";
import type { ApprovedConnection } from "./connector/host.js";

export type StoredWallet = {
  /** v1 or v2 vault (H13 slice 2); readers must use the Any-safe helpers. */
  vault: EncryptedVaultAny;
  backupConfirmed: boolean;
  /** Always "preview" in this shell. Stored so a later build can refuse a mixed record. */
  networkId: "preview";
};

export interface WalletStore {
  read(): Promise<StoredWallet | null>;
  write(record: StoredWallet): Promise<void>;
  clear(): Promise<void>;
  readBalances(): Promise<WalletBalances | null>;
  writeBalances(balances: WalletBalances | null): Promise<void>;
  readApprovals(): Promise<ApprovedConnection[]>;
  writeApprovals(approvals: ApprovedConnection[]): Promise<void>;
}

export class MemoryWalletStore implements WalletStore {
  #record: StoredWallet | null = null;
  #balances: WalletBalances | null = null;
  #approvals: ApprovedConnection[] = [];

  async read(): Promise<StoredWallet | null> {
    return this.#record ? structuredClone(this.#record) : null;
  }

  async write(record: StoredWallet): Promise<void> {
    this.#record = structuredClone(record);
  }

  async clear(): Promise<void> {
    this.#record = null;
    this.#balances = null;
    this.#approvals = [];
  }

  async readBalances(): Promise<WalletBalances | null> {
    return this.#balances ? structuredClone(this.#balances) : null;
  }

  async writeBalances(balances: WalletBalances | null): Promise<void> {
    this.#balances = balances ? structuredClone(balances) : null;
  }

  async readApprovals(): Promise<ApprovedConnection[]> {
    return structuredClone(this.#approvals);
  }

  async writeApprovals(approvals: ApprovedConnection[]): Promise<void> {
    this.#approvals = structuredClone(approvals);
  }
}

export const STORAGE_KEY = "shade-wallet/v1";
export const BALANCES_KEY = "shade-wallet/v1/preview-balances";
export const APPROVALS_KEY = "shade-wallet/v1/connector-approvals";

export class ChromeWalletStore implements WalletStore {
  async read(): Promise<StoredWallet | null> {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const value = result[STORAGE_KEY] as StoredWallet | undefined;
    return value ?? null;
  }

  async write(record: StoredWallet): Promise<void> {
    await chrome.storage.local.set({ [STORAGE_KEY]: record });
  }

  async clear(): Promise<void> {
    await chrome.storage.local.remove([STORAGE_KEY, BALANCES_KEY, APPROVALS_KEY]);
  }

  async readBalances(): Promise<WalletBalances | null> {
    const result = await chrome.storage.local.get(BALANCES_KEY);
    const value = result[BALANCES_KEY] as WalletBalances | undefined;
    return value ?? null;
  }

  async writeBalances(balances: WalletBalances | null): Promise<void> {
    if (balances === null) {
      await chrome.storage.local.remove(BALANCES_KEY);
      return;
    }
    await chrome.storage.local.set({ [BALANCES_KEY]: balances });
  }

  async readApprovals(): Promise<ApprovedConnection[]> {
    const result = await chrome.storage.local.get(APPROVALS_KEY);
    const value = result[APPROVALS_KEY] as ApprovedConnection[] | undefined;
    return value ?? [];
  }

  async writeApprovals(approvals: ApprovedConnection[]): Promise<void> {
    await chrome.storage.local.set({ [APPROVALS_KEY]: approvals });
  }
}
