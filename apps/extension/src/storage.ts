import type { EncryptedVaultV1 } from "@shade-wallet/core";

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
}

export class MemoryWalletStore implements WalletStore {
  #record: StoredWallet | null = null;

  async read(): Promise<StoredWallet | null> {
    return this.#record ? structuredClone(this.#record) : null;
  }

  async write(record: StoredWallet): Promise<void> {
    this.#record = structuredClone(record);
  }

  async clear(): Promise<void> {
    this.#record = null;
  }
}

const STORAGE_KEY = "shade-wallet/v1";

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
    await chrome.storage.local.remove(STORAGE_KEY);
  }
}
