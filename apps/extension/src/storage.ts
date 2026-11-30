import type { EncryptedVaultV1, WalletBalances } from "@shade-wallet/core";

export type StoredWallet = {
  vault: EncryptedVaultV1;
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
}

export class MemoryWalletStore implements WalletStore {
  #record: StoredWallet | null = null;
  #balances: WalletBalances | null = null;

  async read(): Promise<StoredWallet | null> {
    return this.#record ? structuredClone(this.#record) : null;
  }

  async write(record: StoredWallet): Promise<void> {
    this.#record = structuredClone(record);
  }

  async clear(): Promise<void> {
    this.#record = null;
    this.#balances = null;
  }

  async readBalances(): Promise<WalletBalances | null> {
    return this.#balances ? structuredClone(this.#balances) : null;
  }

  async writeBalances(balances: WalletBalances | null): Promise<void> {
    this.#balances = balances ? structuredClone(balances) : null;
  }
}

const STORAGE_KEY = "shade-wallet/v1";
const BALANCES_KEY = "shade-wallet/v1/preview-balances";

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
    await chrome.storage.local.remove([STORAGE_KEY, BALANCES_KEY]);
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
}
